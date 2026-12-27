import { goBackendUrl } from '@/utils/goBackend';
import { useState, type FormEvent } from 'react';
import {
  CONTACT_FORM_HOOK,
  parseFormBlockOptions,
  type FormBlockOptions,
} from '@/utils/formBlocks';

const NAME_MAX = 100;
const EMAIL_MAX = 254;
const MESSAGE_MAX = 5000;

type Status = 'idle' | 'sending' | 'sent' | 'error' | 'limited';

const statusText: Record<Exclude<Status, 'idle' | 'sending'>, string> = {
  sent: 'Thank you, your message was sent.',
  error:
    'Your message could not be sent. Please check the fields and try again.',
  limited: 'Too many messages from here. Please try again later.',
};

/**
 * The contact form. It posts from the browser straight to Go (as the codeword reset
 * does), so Go's limiter sees the visitor's address. The "website" field is a trap
 * people never see.
 */
export default function ContactForm({
  options = parseFormBlockOptions(CONTACT_FORM_HOOK, null),
}: {
  options?: FormBlockOptions;
}) {
  const [status, setStatus] = useState<Status>('idle');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const config = (window as any).TRACTSTACK_CONFIG || {};
    const goBackend = goBackendUrl();
    const tenantId =
      config.tenantId || import.meta.env.PUBLIC_TENANTID || 'default';
    setStatus('sending');
    try {
      const response = await fetch(`${goBackend}/api/v1/contact`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
        },
        body: JSON.stringify({
          name: String(data.get('name') || ''),
          email: String(data.get('email') || ''),
          message: String(data.get('message') || ''),
          website: String(data.get('website') || ''),
        }),
      });
      if (response.ok) {
        form.reset();
        setStatus('sent');
      } else {
        setStatus(response.status === 429 ? 'limited' : 'error');
      }
    } catch {
      setStatus('error');
    }
  }

  const fieldClass =
    'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 shadow-sm focus:border-cyan-600 focus:outline-none focus:ring-1 focus:ring-cyan-600';

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-xl space-y-4 p-6">
      {options.title && (
        <h2 className="font-action text-2xl">{options.title}</h2>
      )}
      {options.text && <p className="text-lg">{options.text}</p>}
      <div>
        <label
          htmlFor="contact-name"
          className="block text-sm font-bold text-gray-700"
        >
          Name
        </label>
        <input
          id="contact-name"
          name="name"
          type="text"
          required
          maxLength={NAME_MAX}
          autoComplete="name"
          className={fieldClass}
        />
      </div>
      <div>
        <label
          htmlFor="contact-email"
          className="block text-sm font-bold text-gray-700"
        >
          Email
        </label>
        <input
          id="contact-email"
          name="email"
          type="email"
          required
          maxLength={EMAIL_MAX}
          autoComplete="email"
          className={fieldClass}
        />
      </div>
      <div>
        <label
          htmlFor="contact-message"
          className="block text-sm font-bold text-gray-700"
        >
          Message
        </label>
        <textarea
          id="contact-message"
          name="message"
          required
          rows={6}
          maxLength={MESSAGE_MAX}
          className={fieldClass}
        />
      </div>
      <div className="hidden" aria-hidden="true">
        <label htmlFor="contact-website">Website</label>
        <input
          id="contact-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>
      <button
        type="submit"
        disabled={status === 'sending'}
        className="rounded-md bg-cyan-700 px-4 py-2 font-bold text-white hover:bg-cyan-800 disabled:opacity-50"
      >
        {status === 'sending' ? 'Sending...' : options.button}
      </button>
      {status !== 'idle' && status !== 'sending' && (
        <p role="status" className="text-sm text-gray-700">
          {statusText[status]}
        </p>
      )}
    </form>
  );
}
