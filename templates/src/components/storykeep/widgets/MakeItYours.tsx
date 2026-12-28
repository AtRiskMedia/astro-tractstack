import { useEffect, useRef, useState } from 'react';
import { useFormState } from '@/hooks/useFormState';
import StringInput from '@/components/form/StringInput';
import FileUpload from '@/components/form/FileUpload';
import { THEME_OPTIONS, getThemeColors } from '@/constants/brandThemes';
import { saveSetupFields } from '@/utils/api/brandConfig';
import { chooseFonts, getFontOptions } from '@/utils/api/fontConfig';
import { switchStaging } from '@/utils/stagingSwitch';
import { sharedLogo, siteCard, tabIcon } from '@/utils/siteImages';
import {
  WEBSITE_KIND,
  firstAddress,
  storyKindsAnswer,
  validateFirstRun,
  type FirstRunState,
} from '@/utils/setupSteps';
import type { BrandConfig } from '@/types/tractstack';

// What a first draft suggests for the site, as it is found out.
export interface Suggested {
  name?: string;
  // Eight colours, as BRAND_COLOURS.
  colours?: string[];
  // A data URL.
  logo?: string;
  // A pair of the core fonts.
  fonts?: string;
  language?: string;
  // The site's own line, the foot of every page, and what a search result says of it.
  slogan?: string;
  footer?: string;
  description?: string;
}

interface MakeItYoursProps {
  brandConfig: BrandConfig;
  // The site's address and sender name are the main admin's to set.
  isMain: boolean;
  suggested?: Suggested;
  // Saved: the site is set up.
  onSaved: () => void;
  button: string;
  busyButton: string;
  onBack?: () => void;
}

const LAUNCH_CHOICES = [
  {
    staging: true,
    title: 'Keep it in staging while I build it',
    detail:
      'Search engines are asked not to list your site. Launch it whenever you are ready.',
  },
  {
    staging: false,
    title: 'Launch my site',
    detail: 'Search engines can list your pages as you publish them.',
  },
];

const PRESETS = THEME_OPTIONS.filter((option) => option !== 'Custom');
const FROM_SITE = 'From your site';

// The little a new site needs to look like itself. What a draft suggests fills what the
// owner has not touched, and never what they have.
export default function MakeItYours({
  brandConfig,
  isMain,
  suggested,
  onSaved,
  button: buttonWords,
  busyButton,
  onBack,
}: MakeItYoursProps) {
  const [address] = useState(() =>
    firstAddress(brandConfig.SITE_URL, window.location.origin)
  );
  const touched = useRef(new Set<keyof FirstRunState>());
  const [pairName, setPairName] = useState('');
  const [useFonts, setUseFonts] = useState(true);

  const { state, updateField, errors, save, saveState, errorMessage } =
    useFormState<FirstRunState>({
      initialData: {
        name: brandConfig.OGTITLE || suggested?.name || '',
        preset: suggested?.colours ? FROM_SITE : 'Default',
        logo: suggested?.logo || '',
        address,
        slogan: brandConfig.SLOGAN || suggested?.slogan || '',
        footer: brandConfig.FOOTER || suggested?.footer || '',
        description: suggested?.description || '',
        staging: true,
      },
      validator: validateFirstRun,
      onSave: async (data) => {
        const name = data.name.trim();
        const siteUrl = data.address.trim();
        const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
        // Before anything else, so that the site is never set up without it. Both choices
        // are sent: a second try may have changed it.
        await switchStaging(data.staging);
        // Then fonts: they are a choice of their own, and a site that is set up leaves
        // this screen.
        if (suggested?.fonts && useFonts) {
          await chooseFonts(tenantId, { pair: suggested.fonts });
        }
        // A tab and a shared link show this site's own picture from the start. One that
        // cannot be drawn is left for later, and holds nothing up.
        const [ink, paper] = coloursOf(data.preset);
        const card = { background: `#${ink}`, text: `#${paper}` };
        const drawn = async (
          has: string | undefined,
          draw: () => Promise<string>
        ) => (has ? '' : draw().catch(() => ''));
        const icon = await drawn(brandConfig.FAVICON, () =>
          tabIcon(data.logo, name, card)
        );
        const logo = await drawn(brandConfig.OGLOGO, () =>
          sharedLogo(data.logo)
        );
        const shared = await drawn(brandConfig.OG, () =>
          siteCard(name, card, data.logo)
        );
        const said = (value: string | undefined) => value?.trim() || '';
        await saveSetupFields(tenantId, {
          SITE_INIT: true,
          STORYKEEPER_KINDS: storyKindsAnswer() || [WEBSITE_KIND.id],
          OGTITLE: name,
          BRAND_COLOURS: coloursOf(data.preset).join(','),
          // Until there is a wordmark, the name is one.
          WORDMARK_MODE: 'name',
          ...(suggested?.language &&
            !brandConfig.SITE_LANG && { SITE_LANG: suggested.language }),
          ...(isMain &&
            !brandConfig.ADMIN_EMAIL_NAME?.trim() && {
              ADMIN_EMAIL_NAME: name,
            }),
          ...(isMain && siteUrl && { SITE_URL: siteUrl }),
          ...(data.logo && { LOGO_BASE64: data.logo }),
          ...(icon && { FAVICON_BASE64: icon }),
          ...(logo && { OGLOGO_BASE64: logo }),
          ...(shared && {
            OG_BASE64: shared,
            OGCARD_BG: card.background,
            OGCARD_TEXT: card.text,
            OGCARD_LOGO: data.logo ? 'true' : 'false',
          }),
          ...(!brandConfig.OGAUTHOR && { OGAUTHOR: name }),
          ...((said(data.slogan) || brandConfig.SLOGAN) && {
            SLOGAN: said(data.slogan),
          }),
          ...((said(data.footer) || brandConfig.FOOTER) && {
            FOOTER: said(data.footer),
          }),
          ...(said(data.description) && { OGDESC: said(data.description) }),
        });
        onSaved();
      },
    });

  const coloursOf = (preset: string) =>
    preset === FROM_SITE && suggested?.colours
      ? suggested.colours
      : getThemeColors(preset);
  const change = (field: keyof FirstRunState, value: string) => {
    touched.current.add(field);
    updateField(field, value);
  };

  useEffect(() => {
    if (!suggested) return;
    const fill = (field: keyof FirstRunState, value: string | undefined) => {
      if (value && !touched.current.has(field) && state[field] !== value) {
        updateField(field, value);
      }
    };
    if (!brandConfig.OGTITLE) fill('name', suggested.name);
    fill('logo', suggested.logo);
    if (!brandConfig.SLOGAN) fill('slogan', suggested.slogan);
    if (!brandConfig.FOOTER) fill('footer', suggested.footer);
    if (!brandConfig.OGDESC) fill('description', suggested.description);
    fill('preset', suggested.colours && FROM_SITE);
  }, [
    suggested?.name,
    suggested?.logo,
    suggested?.colours?.join(),
    suggested?.slogan,
    suggested?.footer,
    suggested?.description,
  ]);

  useEffect(() => {
    if (!suggested?.fonts) return;
    getFontOptions(window.TRACTSTACK_CONFIG?.tenantId || 'default')
      .then(({ core }) => {
        const pair = core.pairs.find((item) => item.id === suggested.fonts);
        const named = (id?: string) =>
          core.families.find((family) => family.id === id)?.name || '';
        if (pair) setPairName(`${named(pair.heading)} and ${named(pair.text)}`);
      })
      .catch(() => {});
  }, [suggested?.fonts]);

  const presets = suggested?.colours ? [FROM_SITE, ...PRESETS] : PRESETS;

  const busy = saveState === 'saving' || saveState === 'success';
  return (
    <form
      className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm md:p-8"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h2 className="text-2xl font-bold text-gray-900">Make it yours</h2>
      <p className="mt-2 text-gray-600">
        Only the name is needed. You can change all of this later.
      </p>
      <div className="mt-6 space-y-6">
        <StringInput
          value={state.name}
          onChange={(value) => change('name', value)}
          label="Site name"
          placeholder="Your site's name"
          maxLength={70}
          required={true}
          error={errors.name}
        />

        <StringInput
          value={state.slogan || ''}
          onChange={(value) => change('slogan', value)}
          label="Slogan"
          maxLength={120}
        />
        {suggested && (
          <div>
            <label
              htmlFor="make-it-yours-description"
              className="block text-sm font-bold text-gray-700"
            >
              For search results and shared links
            </label>
            <textarea
              id="make-it-yours-description"
              rows={3}
              maxLength={300}
              value={state.description || ''}
              onChange={(event) => change('description', event.target.value)}
              className="mt-1 block w-full rounded-md border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300"
            />
          </div>
        )}
        <StringInput
          value={state.footer || ''}
          onChange={(value) => change('footer', value)}
          label="At the foot of every page"
          maxLength={200}
        />

        <fieldset>
          <legend className="block text-sm font-bold text-gray-700">
            Colours
          </legend>
          <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-3">
            {presets.map((preset) => (
              <label
                key={preset}
                className={`cursor-pointer rounded-lg border-2 p-3 ${
                  state.preset === preset
                    ? 'border-cyan-600'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-bold text-gray-900">
                  <input
                    type="radio"
                    name="preset"
                    checked={state.preset === preset}
                    onChange={() => change('preset', preset)}
                    className="h-4 w-4 border-gray-300 text-cyan-600 focus:ring-cyan-600"
                  />
                  {preset}
                </span>
                <span className="mt-2 flex overflow-hidden rounded" aria-hidden>
                  {coloursOf(preset).map((colour, index) => (
                    <span
                      key={index}
                      className="h-6 flex-1"
                      style={{ backgroundColor: `#${colour}` }}
                    />
                  ))}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {suggested?.fonts && pairName && (
          <label className="flex items-start gap-3 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={useFonts}
              onChange={(event) => setUseFonts(event.target.checked)}
              className="mt-0.5 h-5 w-5 flex-shrink-0 rounded border-gray-300 text-cyan-600 focus:ring-cyan-600"
            />
            <span>Use the fonts of your draft: {pairName}</span>
          </label>
        )}

        <FileUpload
          value={state.logo}
          onChange={(value) => change('logo', value)}
          label="Logo (optional)"
          allowedFormats={['svg', 'png', 'jpg', 'jpeg']}
          maxSizeKB={1024}
          showPreview={true}
          allowAnyImageWithWarning={true}
        />

        {isMain && (
          <div>
            <StringInput
              value={state.address}
              onChange={(value) => change('address', value)}
              label="Site address"
              type="url"
              placeholder="https://example.com"
              error={errors.address}
            />
            <p className="mt-1 text-sm text-gray-500">
              {address
                ? 'Search engines and shared links use it.'
                : 'The address you are at now cannot be a public one. Leave this empty and set it when you have your domain.'}
            </p>
          </div>
        )}

        <fieldset>
          <legend className="block text-sm font-bold text-gray-700">
            Ready to launch?
          </legend>
          <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
            {LAUNCH_CHOICES.map(({ staging, title, detail }) => (
              <label
                key={title}
                className={`cursor-pointer rounded-lg border-2 p-3 ${
                  state.staging === staging
                    ? 'border-cyan-600'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-bold text-gray-900">
                  <input
                    type="radio"
                    name="staging"
                    checked={state.staging === staging}
                    onChange={() => updateField('staging', staging)}
                    className="h-4 w-4 border-gray-300 text-cyan-600 focus:ring-cyan-600"
                  />
                  {title}
                </span>
                <span className="mt-1 block text-sm text-gray-500">
                  {detail}
                </span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-sm text-gray-500">
            Anyone with the address can see the pages you publish.
          </p>
        </fieldset>
      </div>

      {saveState === 'error' && (
        <p className="mt-6 text-sm font-bold text-red-600" role="alert">
          Not saved: {errorMessage}
        </p>
      )}
      <div className="mt-8 flex items-center gap-4">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-cyan-600 px-5 py-2.5 text-base font-bold text-white hover:bg-cyan-700 disabled:opacity-50"
        >
          {busy ? busyButton : buttonWords}
        </button>
        {!busy && onBack && (
          <button
            type="button"
            onClick={onBack}
            className="text-sm font-bold text-gray-600 underline hover:text-gray-900"
          >
            Back
          </button>
        )}
      </div>
    </form>
  );
}
