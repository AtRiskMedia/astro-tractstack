import FullScreenDialog from '@/components/form/FullScreenDialog';
import { confirmLeave } from '@/hooks/useUnsavedGuard';
import { announceBrandChange } from '@/stores/navigation';
import StoryKeepDashboard_Advanced from '../Dashboard_Advanced';
import StoryKeepDashboard_Branding from '../Dashboard_Branding';
import {
  isAdvancedForm,
  type SetupForm,
  type StepRole,
} from '@/utils/setupSteps';
import type { BrandConfig } from '@/types/tractstack';

interface SetupDialogProps {
  title: string;
  description?: string;
  form: SetupForm;
  brandConfig: BrandConfig;
  role: StepRole;
  onClose: () => void;
}

// The form a step of Your StoryKeep needs, and only that form: the same one Branding and
// Advanced show, with its own Save.
export default function SetupDialog({
  title,
  description,
  form,
  brandConfig,
  role,
  onClose,
}: SetupDialogProps) {
  const isMain = role === 'main';
  return (
    <FullScreenDialog
      title={title}
      description={description}
      onClose={() => {
        if (confirmLeave('What you typed is not saved. Close anyway?')) {
          onClose();
        }
      }}
    >
      {isAdvancedForm(form) ? (
        <StoryKeepDashboard_Advanced
          brandConfig={brandConfig}
          isMain={isMain}
          only={form}
          onSaved={announceBrandChange}
        />
      ) : (
        <StoryKeepDashboard_Branding
          brandConfig={brandConfig}
          role={role === 'editor' ? 'editor' : 'admin'}
          isMain={isMain}
          only={form}
          onBrandConfigUpdate={announceBrandChange}
        />
      )}
    </FullScreenDialog>
  );
}
