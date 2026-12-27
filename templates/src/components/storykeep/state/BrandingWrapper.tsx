import { useState } from 'react';
import StoryKeepDashboard from '../Dashboard';
import StoryKeepDashboard_Branding from '../Dashboard_Branding';
import FirstRun from '../widgets/FirstRun';
import type { FullContentMapItem, BrandConfig } from '@/types/tractstack';

interface BrandingPageWrapperProps {
  fullContentMap: FullContentMapItem[];
  homeSlug: string;
  role: string | null;
  isMain: boolean;
  initializing: boolean;
  initialBrandConfig: BrandConfig;
}

export default function BrandingPageWrapper({
  fullContentMap,
  homeSlug,
  role,
  isMain,
  initializing,
  initialBrandConfig,
}: BrandingPageWrapperProps) {
  const [brandConfig, setBrandConfig] =
    useState<BrandConfig>(initialBrandConfig);

  // A new site is asked what it is for before it is shown the whole form.
  if (initializing && !brandConfig.SITE_INIT && role === 'admin') {
    return <FirstRun />;
  }

  return (
    <>
      <StoryKeepDashboard
        fullContentMap={fullContentMap}
        homeSlug={homeSlug}
        activeTab="branding"
        role={role}
        initializing={initializing}
        brandConfig={brandConfig}
        onBrandConfigUpdate={setBrandConfig}
      />
      <StoryKeepDashboard_Branding
        brandConfig={brandConfig}
        role={role}
        isMain={isMain}
        onBrandConfigUpdate={setBrandConfig}
      />
    </>
  );
}
