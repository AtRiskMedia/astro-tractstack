import { useState } from 'react';
import type { FormEvent } from 'react';
import { requestCodewordReset } from '@/utils/api/codewordReset';

interface ProfileForgotProps {
  initialEmail?: string;
  onBack: () => void;
}

/** Asks for a codeword-reset link; says the same thing whether or not a profile exists. */
export const ProfileForgot = ({ initialEmail, onBack }: ProfileForgotProps) => {
  const [email, setEmail] = useState(initialEmail || '');
  const [isLoading, setIsLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email) return;
    setIsLoading(true);
    await requestCodewordReset(email.trim());
    setIsLoading(false);
    setSent(true);
  };

  return (
    <>
      <h3 className="py-6 font-action text-xl text-blue-600">
        Reset your codeword
      </h3>

      {sent ? (
        <div className="px-4 pt-6 text-base text-gray-600">
          If a profile exists for that email, a reset link has been sent.
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-4">
            <div className="px-4 pt-6">
              <label
                htmlFor="forgot-email"
                className="block text-sm text-gray-600"
              >
                Email address
              </label>
              <input
                type="email"
                name="email"
                id="forgot-email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isLoading}
                className="mt-2 block w-full rounded-md border-gray-300 bg-white p-3 text-base shadow-sm focus:border-cyan-600 focus:ring-cyan-600"
              />
            </div>

            <div className="col-span-1 flex items-center justify-center py-12">
              <button
                type="submit"
                disabled={isLoading}
                className={`rounded-lg px-3.5 py-2.5 font-action text-white transition-all duration-200 hover:rotate-1 ${
                  isLoading
                    ? 'cursor-not-allowed bg-gray-400'
                    : 'bg-black hover:bg-orange-500'
                }`}
              >
                {isLoading ? 'Sending...' : 'Send reset link'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="flex items-center justify-center pt-6">
        <button
          type="button"
          onClick={onBack}
          className="text-sm text-blue-600 underline hover:text-black"
        >
          Back to unlock
        </button>
      </div>
    </>
  );
};
