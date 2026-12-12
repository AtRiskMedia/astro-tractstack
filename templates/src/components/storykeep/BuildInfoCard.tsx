import { useEffect, useState } from 'react';
import { extendFetch } from './extend/extendFetch';

type Stamp = { jobId: string; builtAt: string };

type BuildInfo = {
  stamp: Stamp | null;
  lastRebuild: string | null;
};

// "2026-12-01T10:00:03Z" reads "2026-12-01 10:00 UTC": the stamp is always UTC.
function formatBuiltAt(builtAt: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(builtAt);
  return match ? `${match[1]} ${match[2]} UTC` : builtAt;
}

async function loadBuildInfo(): Promise<BuildInfo> {
  const info: BuildInfo = { stamp: null, lastRebuild: null };
  try {
    const res = await fetch(`${window.location.origin}/api/extend/stamp`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.jobId === 'string') {
        info.stamp = {
          jobId: data.jobId,
          builtAt: typeof data.builtAt === 'string' ? data.builtAt : '',
        };
      }
    }
  } catch {
    /* the card shows a dash */
  }
  // A dev server cannot be rebuilt from Extend: Go would answer 404, so do not ask.
  if (import.meta.env.DEV || info.stamp?.jobId === 'dev') return info;
  try {
    // Answers only where the site can be rebuilt from Extend.
    const res = await extendFetch('/api/v1/extend/rebuild/latest');
    if (res.ok) {
      const job = await res.json();
      if (job && typeof job.status === 'string' && job.status) {
        info.lastRebuild = job.status;
      }
    }
  } catch {
    /* no rebuild line */
  }
  return info;
}

/**
 * Dashboard card beside System Health: which build of the site is running, and how the
 * last rebuild from Extend ended.
 */
export default function BuildInfoCard() {
  const [info, setInfo] = useState<BuildInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadBuildInfo().then((loaded) => {
      if (!cancelled) setInfo(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const stamp = info?.stamp ?? null;
  const isDevBuild = stamp?.jobId === 'dev';

  return (
    <div className="rounded-lg border border-gray-100 bg-white px-4 py-3 shadow-sm transition-colors hover:border-cyan-100">
      <dt className="text-sm font-bold text-gray-800">Site Build</dt>
      <dd className="mt-2">
        {stamp ? (
          <>
            <div className="text-lg font-bold tracking-tight text-cyan-700">
              {isDevBuild
                ? 'Live (dev)'
                : stamp.builtAt
                  ? formatBuiltAt(stamp.builtAt)
                  : 'Built'}
            </div>
            {!isDevBuild && (
              <div className="mt-1 truncate font-mono text-xs text-gray-600">
                Build {stamp.jobId}
              </div>
            )}
            {info?.lastRebuild && (
              <div className="mt-1 text-xs text-gray-600">
                Last rebuild: {info.lastRebuild}
              </div>
            )}
          </>
        ) : (
          <div className="text-2xl font-bold text-gray-300">-</div>
        )}
      </dd>
    </div>
  );
}
