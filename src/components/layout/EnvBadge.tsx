'use client';
import { appEnv } from '@/lib/app-env';

/** A small corner label on the dev / staging site so nobody mistakes it for the real shop. Renders nothing on production. */
export function EnvBadge() {
  const env = appEnv();
  if (env === 'production') return null;
  const branch = (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_REF || '').slice(0, 14);
  return (
    <div aria-hidden className="pointer-events-none fixed bottom-24 start-2 z-[60] rounded-full bg-amber-400 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-black shadow-lg md:bottom-3">
      {env === 'staging' ? `Test site${branch ? ' · ' + branch : ''} · test data` : 'Local dev'}
    </div>
  );
}
