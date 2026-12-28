import { useEffect, useState } from 'react';
import BooleanToggle from '@/components/form/BooleanToggle';
import { switchStaging } from '@/utils/stagingSwitch';

export default function StagingSection({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The banner has a button of its own.
  useEffect(() => {
    const follow = (event: Event) => {
      setOn((event as CustomEvent<boolean>).detail);
      setError('');
    };
    document.addEventListener('tractstack:staging', follow);
    return () => document.removeEventListener('tractstack:staging', follow);
  }, []);

  const change = async (value: boolean) => {
    setBusy(true);
    setError('');
    try {
      await switchStaging(value);
    } catch (failed) {
      setError(`Not changed. ${(failed as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white shadow md:rounded-lg">
      <div className="px-4 py-5 md:p-6">
        <h3 className="text-base font-bold leading-6 text-gray-900">
          Staging mode
        </h3>
        <div className="mt-2 max-w-xl text-sm text-gray-500">
          <p>
            For a site you are still building, or a copy of one that is live.
            Search engines are asked not to list any page, and the sitemap is
            empty. Anyone with the address can still open the site.
          </p>
        </div>
        <div className="mt-5">
          <BooleanToggle
            value={on}
            onChange={(value) => void change(value)}
            label="Staging mode"
            disabled={busy}
            error={error}
          />
        </div>
      </div>
    </div>
  );
}
