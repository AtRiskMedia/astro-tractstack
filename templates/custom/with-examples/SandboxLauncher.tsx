import { useState, useEffect } from 'react';
import { ProfileStorage } from '@/utils/profileStorage';
import SandboxRegisterForm from '@/components/codehooks/SandboxRegisterForm';

// The pitch is the same for every visitor and is rendered on the server. What
// the second column offers depends on the visitor's stored profile, which only
// the browser has: it is filled in after the view has mounted, in space that is
// held for it (the height of the register form), so nothing moves.
const ACTION_MIN_HEIGHT = '23rem';

export default function SandboxLauncher() {
  const [profileExists, setProfileExists] = useState<boolean | null>(null);

  useEffect(() => {
    setProfileExists(ProfileStorage.hasProfile());
  }, []);

  const handleRegistrationSuccess = () => {
    setProfileExists(true);
  };

  return (
    <div className="mx-auto my-16 max-w-6xl px-4 md:my-24">
      <div className="flex flex-col items-center gap-12 md:flex-row md:gap-16">
        {/* Column 1: The Pitch (Always Visible) */}
        <div className="px-6 text-right md:w-1/2">
          <h2 className="text-4xl font-bold text-gray-900 md:text-5xl">
            Press <span className="italic text-blue-600">your own</span> Tract
            Stack
          </h2>
          <p className="mt-4 text-lg text-gray-600">
            Create an interactive webpage in a sandbox! No credit card required.
          </p>
          {profileExists === false && (
            <p className="mt-8 text-sm text-gray-500">
              Already connected?{' '}
              <a
                href="/storykeep/profile"
                className="font-bold text-blue-600 underline hover:text-blue-500"
              >
                Unlock your profile
              </a>
            </p>
          )}
        </div>

        {/* Column 2: The Action (Switches between Form and Button) */}
        <div
          className="flex w-full max-w-xl flex-col justify-center md:w-1/2"
          style={{ minHeight: ACTION_MIN_HEIGHT }}
        >
          {profileExists === false && (
            <SandboxRegisterForm onSuccess={handleRegistrationSuccess} />
          )}
          {profileExists === true && (
            <div className="flex justify-center md:justify-start">
              <a
                className="transform rounded-xl bg-blue-600 px-6 py-6 text-3xl font-bold text-white shadow-xl transition-transform hover:scale-105 md:text-5xl"
                href="/sandbox"
              >
                Get Crafting
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
