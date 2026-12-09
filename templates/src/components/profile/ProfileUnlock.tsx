import { useEffect, useState } from 'react';
import { ProfileStorage } from '@/utils/profileStorage';
import { tooManyAttemptsMessage } from '@/utils/api/codewordReset';
import type { FormEvent } from 'react';

interface ProfileUnlockProps {
  initialEmail?: string;
  onSuccess?: () => void;
  onError?: (error: string) => void;
  // Shows "Forgot your codeword?" (sites with Resend connected).
  hasResend?: boolean;
  onForgot?: () => void;
}

async function unlockProfile(payload: { email: string; codeword: string }) {
  try {
    const sessionData = ProfileStorage.prepareHandshakeData();

    const response = await fetch('/api/auth/profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: payload.email,
        codeword: payload.codeword,
        sessionId: sessionData.sessionId,
        isUpdate: true,
      }),
    });

    const result = await response.json();

    if (response.status === 429) {
      return {
        success: false,
        error: tooManyAttemptsMessage(response.headers.get('Retry-After')),
        limited: true,
      };
    }

    if (!result.success) {
      ProfileStorage.clearProfile();
      return {
        success: false,
        error: result.error || 'Invalid credentials',
      };
    }

    ProfileStorage.storeSignIn(result);

    return { success: true, data: result };
  } catch (e) {
    console.error('Profile unlock error:', e);
    ProfileStorage.clearProfile();
    return { success: false, error: 'Network error occurred' };
  }
}

const classNames = (...classes: (string | undefined | false)[]): string => {
  return classes.filter(Boolean).join(' ');
};

export const ProfileUnlock = ({
  initialEmail,
  onSuccess,
  onError,
  hasResend = false,
  onForgot,
}: ProfileUnlockProps) => {
  const [submitted, setSubmitted] = useState<boolean | undefined>(undefined);
  const [email, setEmail] = useState(initialEmail || '');
  const [badLogin, setBadLogin] = useState(false);
  const [limitMessage, setLimitMessage] = useState<string | null>(null);
  const [codeword, setCodeword] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBadLogin(false);
    setLimitMessage(null);
    setSubmitted(true);
    setIsLoading(true);

    if (codeword && email) {
      const result = await unlockProfile({
        email,
        codeword,
      });

      if (result.success) {
        ProfileStorage.storeLastEmail(email);
        onSuccess?.();
      } else if (result.limited) {
        setLimitMessage(result.error || null);
        onError?.(result.error || 'Too many attempts');
      } else {
        setBadLogin(true);
        onError?.(result.error || 'Invalid credentials');
      }
    } else {
      console.error('Missing required fields:', { email, codeword });
    }

    setIsLoading(false);
  };

  useEffect(() => {
    if (badLogin) {
      const timeout = setTimeout(() => setBadLogin(false), 5000);
      return () => clearTimeout(timeout);
    }
  }, [badLogin]);

  // Try to get last used email
  useEffect(() => {
    if (!email) {
      const lastEmail = ProfileStorage.getLastEmail();
      if (lastEmail) {
        setEmail(lastEmail);
      }
    }
  }, [email]);

  return (
    <>
      <h3 className="py-6 font-action text-xl text-blue-600">
        Welcome back! Please unlock your profile
      </h3>

      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-4">
          <div className="px-4 pt-6">
            <label htmlFor="email" className="block text-sm text-gray-600">
              Email address
            </label>
            <input
              type="email"
              name="email"
              id="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isLoading}
              className={classNames(
                `mt-2 block w-full rounded-md bg-white p-3 text-base shadow-sm focus:border-cyan-600 focus:ring-cyan-600`,
                submitted && email === `` ? `border-red-500` : `border-gray-300`
              )}
            />
            {submitted && email === `` && (
              <span className="px-4 text-xs text-red-500">Required field.</span>
            )}
          </div>

          <div className="px-4 pt-6">
            <label htmlFor="codeword" className="block text-sm text-gray-600">
              Secret code word
            </label>
            <input
              type="password"
              name="codeword"
              id="codeword"
              autoComplete="off"
              value={codeword}
              onChange={(e) => setCodeword(e.target.value)}
              disabled={isLoading}
              className={classNames(
                `mt-2 block w-full rounded-md bg-white p-3 text-base shadow-sm focus:border-cyan-600 focus:ring-cyan-600`,
                submitted && codeword === ``
                  ? `border-red-500`
                  : `border-gray-300`
              )}
            />
            {submitted && codeword === `` && (
              <span className="px-4 text-xs text-red-500">Required field.</span>
            )}
          </div>

          {badLogin ? (
            <div className="col-span-1 flex items-center justify-center py-6 font-action text-red-500">
              Invalid credentials. Please try again.
            </div>
          ) : null}

          {limitMessage ? (
            <div className="col-span-1 flex items-center justify-center py-6 font-action text-red-500">
              {limitMessage}
            </div>
          ) : null}

          <div className="col-span-1 flex items-center justify-center py-12">
            <button
              type="submit"
              disabled={isLoading}
              className={classNames(
                `rounded-lg px-3.5 py-2.5 font-action text-white transition-all duration-200 hover:rotate-1`,
                isLoading
                  ? `cursor-not-allowed bg-gray-400`
                  : `bg-black hover:bg-orange-500`
              )}
            >
              {isLoading ? 'Unlocking...' : 'Unlock Profile'}
            </button>
          </div>

          {hasResend && onForgot ? (
            <div className="col-span-1 flex items-center justify-center">
              <button
                type="button"
                onClick={onForgot}
                className="text-sm text-blue-600 underline hover:text-black"
              >
                Forgot your codeword?
              </button>
            </div>
          ) : null}

          <div className="col-span-1 flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                // Clear any stored data and reload to show create form
                ProfileStorage.clearProfile();
                window.location.reload();
              }}
              className="text-sm text-blue-600 underline hover:text-black"
            >
              Create new profile instead
            </button>
          </div>
        </div>
      </form>
    </>
  );
};
