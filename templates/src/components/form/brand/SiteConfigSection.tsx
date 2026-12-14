import StringInput from '../StringInput';
import type { BrandConfigState } from '@/types/tractstack';
import type { FormStateReturn } from '@/hooks/useFormState';

interface SiteConfigSectionProps {
  formState: FormStateReturn<BrandConfigState>;
  role: string | null;
  isMain: boolean;
}

export default function SiteConfigSection({
  formState,
  role,
  isMain,
}: SiteConfigSectionProps) {
  const { state, updateField, errors } = formState;
  // Site URL and the two sender fields are the main admin's; the Google
  // Analytics tag is any admin's. The server refuses the rest with a 403.
  const canEditAdminFields = role === 'admin';
  const mainAdminNote = (
    <p className="mt-1 text-xs text-gray-500">
      Only the main admin can change this.
    </p>
  );

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-6">
      <h3 className="mb-4 text-lg font-bold text-gray-900">
        Site Configuration
      </h3>

      <div className="space-y-6">
        <StringInput
          value={state.siteUrl}
          onChange={(value) => updateField('siteUrl', value)}
          label="Site URL"
          type="url"
          placeholder="https://example.com"
          required={isMain}
          disabled={!isMain}
          error={errors.siteUrl}
        />
        {!isMain && mainAdminNote}

        <StringInput
          value={state.slogan}
          onChange={(value) => updateField('slogan', value)}
          label="Site Slogan"
          placeholder="Your site tagline"
          maxLength={142}
          required={true}
          error={errors.slogan}
        />

        <StringInput
          value={state.footer}
          onChange={(value) => updateField('footer', value)}
          label="Footer Text"
          placeholder="© 2025 Your Company"
          maxLength={142}
          required={true}
          error={errors.footer}
        />

        <StringInput
          value={state.siteLang}
          onChange={(value) => updateField('siteLang', value)}
          label="Site Language"
          placeholder="en"
          maxLength={12}
          required={true}
          error={errors.siteLang}
        />
        <p className="mt-1 text-xs text-gray-500">
          The one language of the site's public pages, as a language tag: en,
          fr, pt-BR.
        </p>

        <StringInput
          value={state.adminEmail}
          onChange={(value) => updateField('adminEmail', value)}
          label="Admin Email"
          type="email"
          placeholder="admin@example.com"
          required={isMain}
          disabled={!isMain}
          error={errors.adminEmail}
        />
        {!isMain && mainAdminNote}

        <StringInput
          value={state.adminEmailName}
          onChange={(value) => updateField('adminEmailName', value)}
          label="Admin Email Name"
          placeholder="Your Site Name"
          required={isMain}
          disabled={!isMain}
          error={errors.adminEmailName}
        />
        {!isMain && mainAdminNote}

        <StringInput
          value={state.gtag}
          onChange={(value) => updateField('gtag', value)}
          label="Google Analytics Tag"
          placeholder="GA-XXXXXXXXX-X"
          disabled={!canEditAdminFields}
          error={errors.gtag}
        />
        {!canEditAdminFields && (
          <p className="mt-1 text-xs text-gray-500">
            Only an admin can change this.
          </p>
        )}
      </div>
    </div>
  );
}
