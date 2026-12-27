import { useState, type FormEvent } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import { joinList } from '@/utils/api/mailingList';
import { press, PressError, sandboxSaid } from '@/utils/press/api';
import {
  hubOf,
  orderError,
  orderHosting,
  siteIdFree,
  type SandboxSite,
} from '@/utils/press/sandboxSite';
import type { Suitcase } from '@/utils/press/unpack';
import { pressWords } from '@/utils/press/words';
import { release } from '@/utils/compositor/paneMade';
import { DOCS, INSTALL_COMMAND } from '@/constants/pressLinks';
import {
  field,
  label,
  primary,
  quiet,
  textLink,
} from '@/components/press/styles';

interface KeepThisProps {
  buildId: string;
  site: SandboxSite;
  // Leads may be taken here.
  mayAsk: boolean;
  open: boolean;
  onClose: () => void;
  // Keeps the last edits before the draft is packed.
  before?: () => Promise<void>;
}

const fileName = (name: string) =>
  `${
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'draft'
  }.suitcase.json`;

export function downloadSuitcase(kit: Suitcase): void {
  const address = URL.createObjectURL(
    new Blob([JSON.stringify(kit)], { type: 'application/json' })
  );
  const link = document.createElement('a');
  link.href = address;
  link.download = fileName(kit.site.name);
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

const why = (error: unknown) =>
  error instanceof PressError
    ? pressWords(error.code, error.resets)
    : error instanceof Error
      ? error.message
      : 'Try again.';

function Hand({ words, note }: { words: SandboxSite['hand']; note: string }) {
  const [status, setStatus] = useState<
    'idle' | 'sending' | 'joined' | 'error' | 'limited'
  >('idle');
  const said = words || {};
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setStatus('sending');
    const answer = await joinList({
      firstName: String(data.get('firstName') || ''),
      email: String(data.get('email') || ''),
      website: String(data.get('website') || ''),
      source: 'sandbox',
      page: '/sandbox',
      note,
    });
    if (answer === 'joined') sandboxSaid('hand');
    setStatus(answer);
  };
  if (status === 'joined') {
    return (
      <p
        className="mt-6 border-t border-gray-200 pt-4 text-gray-800"
        role="status"
      >
        Thanks, we'll be in touch. Your draft is yours either way.
      </p>
    );
  }
  return (
    <form onSubmit={send} className="mt-6 border-t border-gray-200 pt-4">
      <h3 className="text-base font-bold text-gray-900">
        {said.title || 'Want a hand?'}
      </h3>
      <p className="mt-1 text-sm text-gray-700">
        {said.text ||
          "Leave your email and we'll get in touch about your draft."}
      </p>
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div>
          <label htmlFor="hand-name" className={label}>
            First name
          </label>
          <input
            id="hand-name"
            name="firstName"
            required
            maxLength={60}
            autoComplete="given-name"
            className={field}
          />
        </div>
        <div>
          <label htmlFor="hand-email" className={label}>
            Email
          </label>
          <input
            id="hand-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            className={field}
          />
        </div>
      </div>
      <input
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="sr-only"
      />
      <button
        type="submit"
        disabled={status === 'sending'}
        className={`mt-3 ${quiet}`}
      >
        {status === 'sending' ? 'Sending…' : 'Ask for a hand'}
      </button>
      <p className="mt-2 text-xs text-gray-600">
        {note ? `We'll see that it was made from ${note}. ` : ''}No newsletter.
      </p>
      {(status === 'error' || status === 'limited') && (
        <p className="mt-2 text-sm font-bold text-red-600" role="alert">
          {status === 'limited'
            ? 'Too many requests from here. Please try again later.'
            : 'That did not work. Check your name and email, and try again.'}
        </p>
      )}
    </form>
  );
}

// Two ways to keep a draft, neither hidden: take it away for nothing, or have it hosted.
export default function KeepThis({
  buildId,
  site,
  mayAsk,
  open,
  onClose,
  before,
}: KeepThisProps) {
  const hub = hubOf(site);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [have, setHave] = useState(false);
  // Asked once: not again after a second download.
  const [asked, setAsked] = useState(false);
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [plan, setPlan] = useState('');
  const [order, setOrder] = useState({
    siteId: '',
    name: '',
    email: '',
    password: '',
  });

  const pack = async () => {
    await before?.();
    await press('full', { id: buildId }).catch(() => null);
    return press<Suitcase>('suitcase', {
      id: buildId,
      release: release(),
    });
  };

  const download = async () => {
    setBusy('download');
    setError('');
    try {
      const kit = await pack();
      downloadSuitcase(kit);
      setNote(
        kit.source.address
          .replace(/^https?:\/\/(www\.)?/, '')
          .replace(/\/$/, '')
      );
      setAsked(have);
      setHave(true);
      sandboxSaid('downloaded');
    } catch (err) {
      setError(why(err));
    } finally {
      setBusy('');
    }
  };

  const host = async (event: FormEvent) => {
    event.preventDefault();
    const wrong = orderError({ ...order, plan });
    if (wrong) return setError(wrong);
    setBusy('host');
    setError('');
    try {
      if (!(await siteIdFree(hub!.address, order.siteId))) {
        throw new Error('That site id is taken. Choose another.');
      }
      const next = await orderHosting(
        hub!.address,
        { ...order, plan },
        JSON.stringify(await pack()),
        `${window.location.origin}/sandbox`
      );
      sandboxSaid('hosting');
      window.location.href = next;
    } catch (err) {
      setError(
        err instanceof TypeError
          ? 'The host did not answer. Try again, or download your draft.'
          : why(err)
      );
      setBusy('');
    }
  };

  const text = (
    name: keyof typeof order,
    words: string,
    type = 'text',
    more = {}
  ) => (
    <div>
      <label htmlFor={`host-${name}`} className={label}>
        {words}
      </label>
      <input
        id={`host-${name}`}
        type={type}
        value={order[name]}
        onChange={(event) => setOrder({ ...order, [name]: event.target.value })}
        className={field}
        {...more}
      />
    </div>
  );

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(event) => !event.open && onClose()}
      modal={true}
    >
      <Portal>
        <Dialog.Backdrop
          className="fixed inset-0 bg-black bg-opacity-75"
          style={{ zIndex: 9005 }}
        />
        <Dialog.Positioner
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{ zIndex: 9006 }}
        >
          <Dialog.Content
            className="w-full max-w-3xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl md:p-8"
            style={{ maxHeight: '90vh' }}
          >
            <div className="flex items-start justify-between gap-4">
              <Dialog.Title className="text-2xl font-bold text-gray-900">
                {have ? 'You have it.' : 'Keep this'}
              </Dialog.Title>
              <button type="button" onClick={onClose} className={textLink}>
                Close
              </button>
            </div>

            {have ? (
              <div className="mt-4">
                <p className="text-gray-800">Two steps to open it:</p>
                <ol className="mt-3 list-decimal space-y-3 pl-5 text-gray-800">
                  <li>
                    Install Tract Stack:
                    <span className="mt-1 block overflow-x-auto rounded-md bg-gray-900 px-3 py-2 font-mono text-sm text-white">
                      {INSTALL_COMMAND}
                    </span>
                    <button
                      type="button"
                      className={`mt-1 ${textLink}`}
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(INSTALL_COMMAND)
                          .then(() => setCopied(true));
                      }}
                    >
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </li>
                  <li>
                    On the first screen, choose <strong>Bring a draft</strong>,
                    and pick this file.
                  </li>
                </ol>
                <p className="mt-4">
                  <a
                    href={DOCS.bringADraft}
                    target="_blank"
                    rel="noopener"
                    className={textLink}
                  >
                    Step by step, with what you need first
                  </a>
                </p>
                <button
                  type="button"
                  className={`mt-4 ${quiet}`}
                  disabled={busy !== ''}
                  onClick={() => void download()}
                >
                  {busy ? 'Packing…' : 'Download it again'}
                </button>
                {mayAsk && site.hand !== false && !asked && (
                  <Hand words={site.hand} note={note} />
                )}
              </div>
            ) : plan && hub ? (
              <form onSubmit={host} className="mt-4 space-y-4" noValidate>
                <p className="text-gray-700">
                  {hub.plans.find((item) => item.id === plan)?.name},{' '}
                  {hub.plans.find((item) => item.id === plan)?.price}.
                </p>
                {text('name', 'Your name', 'text', { autoComplete: 'name' })}
                {text(
                  'siteId',
                  plan === 'free'
                    ? 'Site id: the first part of its address'
                    : 'Site id (you can use your own domain later)',
                  'text',
                  {
                    autoCapitalize: 'none',
                    spellCheck: false,
                    placeholder: 'your-site',
                    maxLength: 12,
                  }
                )}
                {text('email', 'Email', 'email', { autoComplete: 'email' })}
                {text('password', 'Password', 'password', {
                  autoComplete: 'new-password',
                })}
                <div className="flex items-center gap-4">
                  <button
                    type="submit"
                    className={primary}
                    disabled={busy !== ''}
                  >
                    {busy ? 'Sending your draft…' : 'Go on'}
                  </button>
                  <button
                    type="button"
                    className={textLink}
                    onClick={() => setPlan('')}
                  >
                    Back
                  </button>
                </div>
              </form>
            ) : (
              <div
                className={`mt-6 grid grid-cols-1 gap-6 ${hub ? 'md:grid-cols-2' : ''}`}
              >
                <section className="rounded-lg border border-gray-200 p-4">
                  <h3 className="text-lg font-bold text-gray-900">
                    Take it with you, <span className="font-normal">free</span>
                  </h3>
                  <p className="mt-2 text-gray-700">
                    Download your draft and open it in your own copy of Tract
                    Stack.
                  </p>
                  <button
                    type="button"
                    className={`mt-4 ${primary}`}
                    disabled={busy !== ''}
                    onClick={() => void download()}
                  >
                    {busy ? 'Packing…' : 'Download my draft'}
                  </button>
                </section>
                {hub && (
                  <section className="rounded-lg border border-gray-200 p-4">
                    <h3 className="text-lg font-bold text-gray-900">
                      We'll host it
                    </h3>
                    <p className="mt-2 text-gray-700">
                      Your draft becomes your site, with nothing to install.
                    </p>
                    <ul className="mt-3 space-y-2">
                      {hub.plans.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-center justify-between gap-3"
                        >
                          <span className="text-sm text-gray-800">
                            <strong>{item.name}</strong> {item.price}
                            {item.about && (
                              <span className="block text-gray-600">
                                {item.about}
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            className={quiet}
                            onClick={() => setPlan(item.id)}
                          >
                            Choose
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}
            {error && (
              <p className="mt-4 text-sm font-bold text-red-600" role="alert">
                {error}
              </p>
            )}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
