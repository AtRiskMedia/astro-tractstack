import { useEffect, useState } from 'react';
import { navigate } from 'astro:transitions/client';
import { useFormState } from '@/hooks/useFormState';
import {
  convertToLocalState,
  convertToBackendFormat,
  validateBrandConfig,
} from '@/utils/api/brandHelpers';
import { saveBrandConfigWithStateUpdate } from '@/utils/api/brandConfig';
import BrandColorsSection from '@/components/form/brand/BrandColorsSection';
import FontsSection from '@/components/form/brand/FontsSection';
import BrandAssetsSection from '@/components/form/brand/BrandAssetsSection';
import SiteConfigSection from '@/components/form/brand/SiteConfigSection';
import SocialLinksSection from '@/components/form/brand/SocialLinksSection';
import SEOSection from '@/components/form/brand/SEOSection';
import { scrollToSection } from '@/utils/scrollToSection';
import type { BrandingForm } from '@/utils/setupSteps';
import UnsavedChangesBar from '@/components/form/UnsavedChangesBar';
import type { BrandConfig, BrandConfigState } from '@/types/tractstack';

interface StoryKeepDashboardBrandingProps {
  brandConfig: BrandConfig;
  role: string | null;
  isMain: boolean;
  onBrandConfigUpdate?: (config: BrandConfig) => void;
  // One section alone, for a step of Your StoryKeep.
  only?: BrandingForm;
}

export default function StoryKeepDashboard_Branding({
  brandConfig,
  role,
  isMain,
  onBrandConfigUpdate,
  only,
}: StoryKeepDashboardBrandingProps) {
  const [currentBrandConfig, setCurrentBrandConfig] = useState(brandConfig);
  const initialState: BrandConfigState =
    convertToLocalState(currentBrandConfig);

  const formState = useFormState({
    initialData: initialState,
    validator: (state: BrandConfigState) =>
      validateBrandConfig(state, { mainAdminFields: isMain }),
    onSave: async (data) => {
      try {
        const isFirstSave = !currentBrandConfig.SITE_INIT;

        const updatedState = await saveBrandConfigWithStateUpdate(
          window.TRACTSTACK_CONFIG?.tenantId || 'default',
          data
        );

        // Preserve existing paths when updating parent state
        const updatedBrandConfig = {
          ...currentBrandConfig,
          ...convertToBackendFormat(updatedState),
        };

        // Update local state
        setCurrentBrandConfig(updatedBrandConfig);

        if (onBrandConfigUpdate) {
          onBrandConfigUpdate(updatedBrandConfig);
        }

        if (isFirstSave) {
          navigate('/storykeep');
        }
      } catch (error) {
        console.error('Save failed:', error);
        throw error;
      }
    },
    unsavedChanges: {
      enableBrowserWarning: true,
      browserWarningMessage: 'Your brand configuration changes will be lost!',
    },
  });

  // A link from another screen names a section in its hash. The form is drawn
  // after the browser has looked for it, so the page is taken there once it is.
  useEffect(() => {
    if (only) return;
    let stop = () => {};
    const followHash = () => {
      const target = window.location.hash.slice(1);
      stop();
      if (target) stop = scrollToSection(target);
    };
    followHash();
    window.addEventListener('hashchange', followHash);
    return () => {
      stop();
      window.removeEventListener('hashchange', followHash);
    };
  }, []);

  return (
    <div className="space-y-8">
      {!only && (
        <div className="border-b border-gray-200 pb-4">
          <h2 className="text-2xl font-bold text-gray-900">
            Brand Configuration
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            Configure your site's branding, colors, assets, and social presence.
          </p>
        </div>
      )}

      {(!only || only === 'site') && (
        <SiteConfigSection formState={formState} role={role} isMain={isMain} />
      )}
      {!only && <BrandColorsSection formState={formState} />}
      {!only && role === 'admin' && currentBrandConfig.SITE_INIT && (
        <FontsSection
          siteName={
            currentBrandConfig.OGTITLE ||
            currentBrandConfig.OGAUTHOR ||
            'The name of your site'
          }
        />
      )}
      {(!only || only === 'assets') && (
        <BrandAssetsSection formState={formState} />
      )}
      {(!only || only === 'seo') && <SEOSection formState={formState} />}
      {(!only || only === 'socials') && (
        <SocialLinksSection formState={formState} />
      )}

      <UnsavedChangesBar
        formState={formState}
        message="You have unsaved brand configuration changes"
        saveLabel="Save Brand Config"
        cancelLabel="Discard Changes"
      />
    </div>
  );
}
