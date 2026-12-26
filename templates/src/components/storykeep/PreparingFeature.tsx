import { useEffect, useRef } from 'react';

interface PreparingFeatureProps {
  // Creates what the feature keeps in StoryKeep. It settles when it is done or failed,
  // and `error` then says which.
  prepare: () => Promise<void>;
  error: string | null;
  busy: boolean;
}

// Shown the first time a feature's area is opened, while its resource type is made. There
// is nothing to decide, so nothing is asked; a failure can be tried again.
export default function PreparingFeature({
  prepare,
  error,
  busy,
}: PreparingFeatureProps) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void prepare();
  }, [prepare]);

  return (
    <div className="mt-8 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      {error && !busy ? (
        <>
          <p className="text-sm font-bold text-red-700" role="alert">
            This area could not be prepared: {error}
          </p>
          <button
            type="button"
            onClick={() => void prepare()}
            className="mt-4 rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white hover:bg-cyan-700"
          >
            Try again
          </button>
        </>
      ) : (
        <p className="text-sm text-gray-600" role="status">
          Preparing this area...
        </p>
      )}
    </div>
  );
}
