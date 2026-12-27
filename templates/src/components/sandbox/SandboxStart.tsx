import { useEffect, useState } from 'react';
import custom from '@/custom/sandbox';
import PressBuild from '@/components/press/PressBuild';
import PressStart, { isChannel } from '@/components/press/PressStart';
import { card, primary } from '@/components/press/styles';
import {
  press,
  PressError,
  renewSandboxToken,
  sandboxSaid,
  type PressView,
} from '@/utils/press/api';
import { pressWords } from '@/utils/press/words';
import { sandboxTokenStore } from '@/stores/storykeep';
import { DOCS } from '@/constants/pressLinks';
import KeepThis from './KeepThis';
import SandboxBar from './SandboxBar';

interface SandboxStartProps {
  token: string;
  blocks: string[];
  // From a link: an address or a handle, filled in and not started.
  from: string;
  mayAsk: boolean;
}

// The front of the sandbox: one question, one box, and then their own page.
export default function SandboxStart({
  token,
  blocks,
  from,
  mayAsk,
}: SandboxStartProps) {
  // Before anything is asked: every request here goes through the relay.
  if (!sandboxTokenStore.get()) sandboxTokenStore.set(token);
  const [build, setBuild] = useState<string | null>(null);
  const [channels, setChannels] = useState<'any' | 'own' | 'none'>('none');
  const [typed, setTyped] = useState(from);
  const [problem, setProblem] = useState('');
  const [error, setError] = useState('');
  const [view, setView] = useState<PressView | null>(null);
  const [keeping, setKeeping] = useState(false);

  useEffect(() => {
    const stop = renewSandboxToken();
    press('current')
      .then((answer) => {
        // The channel connected to this site is its owner's, not a visitor's.
        setChannels(answer.channels === 'any' ? 'any' : 'none');
        setBuild(answer.id || '');
        if (!answer.writes)
          setError('The sandbox is closed for now. Please check back later.');
        else if (!answer.id) sandboxSaid('arrived');
      })
      .catch((err) =>
        setError(
          err instanceof PressError
            ? pressWords(err.code)
            : 'The sandbox did not answer. Please try again.'
        )
      );
    return stop;
  }, []);

  if (error)
    return (
      <p className={`mx-auto max-w-2xl ${card}`} role="alert">
        {error}
      </p>
    );
  if (build === null)
    return <p className={`mx-auto max-w-2xl ${card}`}>Loading…</p>;

  if (build) {
    return (
      <>
        {view?.whole && (
          <div className="-mx-3.5 -mt-3.5 mb-6 md:-mx-8 md:-mt-8">
            <SandboxBar
              until={view.until}
              onKeep={() => {
                sandboxSaid('keep');
                setKeeping(true);
              }}
            />
          </div>
        )}
        <PressBuild
          key={build}
          id={build}
          answersEither
          onView={setView}
          onGone={(why = '') => {
            setView(null);
            setProblem(why);
            setBuild('');
          }}
          actions={(_, finished) => (
            <>
              <a
                href="/sandbox?edit=home"
                aria-disabled={!finished}
                className={`hidden md:inline-block ${primary} ${finished ? '' : 'pointer-events-none opacity-50'}`}
              >
                Change anything
              </a>
              <span className="text-sm text-gray-600 md:hidden">
                Open this on a computer to change it.
              </span>
            </>
          )}
        />
        <KeepThis
          buildId={build}
          site={custom}
          mayAsk={mayAsk}
          open={keeping}
          onClose={() => setKeeping(false)}
        />
      </>
    );
  }

  const channel = isChannel(typed);
  return (
    <PressStart
      key={problem}
      heading={
        <h1 className="text-3xl font-bold text-gray-900 md:text-4xl">
          Does your {channel ? 'channel' : 'site'} have magic paths?
        </h1>
      }
      intro={
        <>
          <p className="mt-3 text-lg text-gray-700">
            {channel
              ? 'YouTube gives a first-time viewer and a ten-year subscriber the same channel page. Your site can give each their own.'
              : "Paste its address. In about a minute you'll have a first draft, and your answer."}
          </p>
          <p className="mt-2 text-gray-600">
            No account. Yours to keep.{' '}
            <a
              href={DOCS.sandbox}
              target="_blank"
              rel="noopener"
              className="underline"
            >
              How this works
            </a>
          </p>
        </>
      }
      channels={channels}
      blocks={blocks}
      privacyUrl="/privacy"
      from={from}
      mayBring={false}
      way={problem ? 'words' : 'address'}
      problem={problem}
      onTyped={setTyped}
      onBegun={(id) => {
        setProblem('');
        setBuild(id);
      }}
    />
  );
}
