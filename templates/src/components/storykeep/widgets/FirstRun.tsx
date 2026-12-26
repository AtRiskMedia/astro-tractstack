import { useState } from 'react';
import { navigate } from 'astro:transitions/client';
import { useFormState } from '@/hooks/useFormState';
import StringInput from '@/components/form/StringInput';
import FileUpload from '@/components/form/FileUpload';
import { THEME_OPTIONS, getThemeColors } from '@/constants/brandThemes';
import { saveSetupFields } from '@/utils/api/brandConfig';
import {
  QUESTION_KINDS,
  WEBSITE_KIND,
  firstAddress,
  validateFirstRun,
  type FirstRunState,
} from '@/utils/setupSteps';
import type { BrandConfig } from '@/types/tractstack';

interface FirstRunProps {
  brandConfig: BrandConfig;
  // The site's address and sender name are the main admin's to set.
  isMain: boolean;
}

const PRESETS = THEME_OPTIONS.filter((option) => option !== 'Custom');

// The first two screens of a new site: what kind of story it keeps, and the little it
// needs to look like itself. Both are saved together; everything else can wait, and is
// listed in Your StoryKeep.
export default function FirstRun({ brandConfig, isMain }: FirstRunProps) {
  const [asked, setAsked] = useState(false);
  const [kinds, setKinds] = useState<string[]>([WEBSITE_KIND.id]);
  const [address] = useState(() =>
    firstAddress(brandConfig.SITE_URL, window.location.origin)
  );

  const { state, updateField, errors, save, saveState, errorMessage } =
    useFormState<FirstRunState>({
      initialData: {
        name: brandConfig.OGTITLE || '',
        preset: 'Default',
        logo: '',
        address,
      },
      validator: validateFirstRun,
      onSave: async (data) => {
        const name = data.name.trim();
        const siteUrl = data.address.trim();
        await saveSetupFields(window.TRACTSTACK_CONFIG?.tenantId || 'default', {
          SITE_INIT: true,
          STORYKEEPER_KINDS: kinds,
          OGTITLE: name,
          BRAND_COLOURS: getThemeColors(data.preset).join(','),
          ...(isMain &&
            !brandConfig.ADMIN_EMAIL_NAME?.trim() && {
              ADMIN_EMAIL_NAME: name,
            }),
          ...(isMain && siteUrl && { SITE_URL: siteUrl }),
          ...(data.logo && { LOGO_BASE64: data.logo }),
        });
        navigate('/storykeep');
      },
    });

  const card =
    'mx-auto max-w-2xl rounded-lg border border-gray-200 bg-white p-6 shadow-sm md:p-8';
  const button =
    'rounded-md bg-cyan-600 px-5 py-2.5 text-base font-bold text-white hover:bg-cyan-700 disabled:opacity-50';

  if (!asked) {
    return (
      <form
        className={card}
        onSubmit={(event) => {
          event.preventDefault();
          setAsked(true);
        }}
      >
        <h1
          id="story-kinds"
          className="text-2xl font-bold text-gray-900 md:text-3xl"
        >
          What kind of story are you keeping?
        </h1>
        <p className="mt-2 text-gray-600">
          Pick any that fit. You can change this later.
        </p>
        <div
          role="group"
          aria-labelledby="story-kinds"
          className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2"
        >
          {QUESTION_KINDS.map((kind) => {
            const chosen = kinds.includes(kind.id);
            // Every site is a website.
            const fixed = kind.id === WEBSITE_KIND.id;
            return (
              <label
                key={kind.id}
                className={`flex items-start gap-3 rounded-lg border-2 p-4 ${
                  fixed ? 'md:col-span-2' : 'cursor-pointer'
                } ${
                  chosen
                    ? 'border-cyan-600 bg-cyan-50'
                    : 'border-gray-200 bg-white hover:border-gray-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={chosen}
                  disabled={fixed}
                  onChange={() =>
                    setKinds(
                      chosen
                        ? kinds.filter((id) => id !== kind.id)
                        : [...kinds, kind.id]
                    )
                  }
                  className="mt-1 h-5 w-5 flex-shrink-0 rounded border-gray-300 text-cyan-600 focus:ring-cyan-600"
                />
                <span>
                  <span className="block text-lg font-bold text-gray-900">
                    {kind.label}
                  </span>
                  <span className="block text-sm text-gray-600">
                    {kind.line}
                  </span>
                  <span className="mt-2 block text-xs text-gray-700">
                    <strong>Needs:</strong> {kind.needs.join(', ') || 'nothing'}
                  </span>
                  {kind.optional.length > 0 && (
                    <span className="block text-xs text-gray-700">
                      <strong>Optional:</strong> {kind.optional.join(', ')}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
        <div className="mt-8">
          <button type="submit" className={button}>
            Continue
          </button>
        </div>
      </form>
    );
  }

  const busy = saveState === 'saving' || saveState === 'success';
  return (
    <form
      className={card}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">
        Make it yours
      </h1>
      <p className="mt-2 text-gray-600">
        Only the name is needed. You can change all of this later.
      </p>
      <div className="mt-6 space-y-6">
        <StringInput
          value={state.name}
          onChange={(value) => updateField('name', value)}
          label="Site name"
          placeholder="Your site's name"
          maxLength={70}
          required={true}
          error={errors.name}
        />

        <fieldset>
          <legend className="block text-sm font-bold text-gray-700">
            Colours
          </legend>
          <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-3">
            {PRESETS.map((preset) => (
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
                    onChange={() => updateField('preset', preset)}
                    className="h-4 w-4 border-gray-300 text-cyan-600 focus:ring-cyan-600"
                  />
                  {preset}
                </span>
                <span className="mt-2 flex overflow-hidden rounded" aria-hidden>
                  {getThemeColors(preset).map((colour, index) => (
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

        <FileUpload
          value={state.logo}
          onChange={(value) => updateField('logo', value)}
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
              onChange={(value) => updateField('address', value)}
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
      </div>

      {saveState === 'error' && (
        <p className="mt-6 text-sm font-bold text-red-600" role="alert">
          Not saved: {errorMessage}
        </p>
      )}
      <div className="mt-8 flex items-center gap-4">
        <button type="submit" disabled={busy} className={button}>
          {busy ? 'Opening...' : 'Open my StoryKeep'}
        </button>
        {!busy && (
          <button
            type="button"
            onClick={() => setAsked(false)}
            className="text-sm font-bold text-gray-600 underline hover:text-gray-900"
          >
            Back
          </button>
        )}
      </div>
    </form>
  );
}
