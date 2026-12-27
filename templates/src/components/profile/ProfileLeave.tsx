import { useState } from 'react';
import { leaveList } from '@/utils/api/mailingList';

// The page a leave link opens. It has a button because mail scanners open links.
export const ProfileLeave = ({ token }: { token: string }) => {
  const [state, setState] = useState<'ask' | 'busy' | 'left'>('ask');
  const [error, setError] = useState('');

  return (
    <div className="border border-dashed border-myblue/20 bg-mywhite p-6">
      {state === 'left' ? (
        <p role="status" className="text-lg text-black">
          You're off the list. We won't write to you again.
        </p>
      ) : (
        <>
          <h3 className="pb-4 font-action text-xl text-blue-600">
            Leave the mailing list?
          </h3>
          <button
            type="button"
            disabled={state === 'busy'}
            onClick={async () => {
              setState('busy');
              const problem = await leaveList(token);
              setError(problem);
              setState(problem ? 'ask' : 'left');
            }}
            className="rounded-lg bg-black px-3.5 py-2.5 font-action text-white hover:bg-orange-500"
          >
            Leave the list
          </button>
          {error && (
            <p role="alert" className="pt-4 text-base text-red-500">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
};
