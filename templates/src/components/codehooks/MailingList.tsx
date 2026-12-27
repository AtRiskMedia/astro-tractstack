import { useState, type FormEvent } from 'react';
import { joinList } from '@/utils/api/mailingList';
import type { FormBlockOptions } from '@/utils/formBlocks';

const statusText = {
  joined: "You're on the list.",
  error: 'That did not work. Please check your name and email, and try again.',
  limited: 'Too many requests from here. Please try again later.',
};

interface MailingListProps {
  options: FormBlockOptions;
  // Resend is connected, so a subscriber can leave by a link in every email.
  hasResend: boolean;
}

export default function MailingList({ options, hasResend }: MailingListProps) {
  const [status, setStatus] = useState<
    'idle' | 'sending' | keyof typeof statusText
  >('idle');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setStatus('sending');
    setStatus(
      await joinList({
        firstName: String(data.get('firstName') || ''),
        email: String(data.get('email') || ''),
        website: String(data.get('website') || ''),
        source: 'list',
        page: window.location.pathname,
      })
    );
  }

  const fieldClass =
    'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-cyan-600 focus:outline-none focus:ring-1 focus:ring-cyan-600';

  return (
    <div className="mx-auto max-w-xl p-6">
      {options.title && (
        <h2 className="mb-2 font-action text-2xl">{options.title}</h2>
      )}
      {options.text && <p className="mb-4 text-lg">{options.text}</p>}
      {status === 'joined' ? (
        <p role="status" className="text-lg font-bold">
          {statusText.joined}
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="list-first-name"
              className="block text-sm font-bold"
            >
              First name
            </label>
            <input
              id="list-first-name"
              name="firstName"
              type="text"
              required
              maxLength={100}
              autoComplete="given-name"
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="list-email" className="block text-sm font-bold">
              Email
            </label>
            <input
              id="list-email"
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              className={fieldClass}
            />
          </div>
          <div className="hidden" aria-hidden="true">
            <label htmlFor="list-website">Website</label>
            <input
              id="list-website"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
            />
          </div>
          <button
            type="submit"
            disabled={status === 'sending'}
            className="rounded-md px-4 py-2 font-bold disabled:opacity-50"
            style={{ background: 'var(--brand-1)', color: 'var(--brand-2)' }}
          >
            {status === 'sending' ? 'Sending...' : options.button}
          </button>
          <p className="text-sm">
            We'll only write with major news.{' '}
            {hasResend ? 'Leave any time.' : 'Ask us any time to take you off.'}
          </p>
          {(status === 'error' || status === 'limited') && (
            <p role="alert" className="text-sm font-bold">
              {statusText[status]}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
