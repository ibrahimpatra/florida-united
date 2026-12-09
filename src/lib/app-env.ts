/**
 * Which copy of the shop is running: production (the real shop), staging (the dev / preview site) or development (your own computer).
 * Works on the server and in the browser. On Vercel nothing needs to be set: VERCEL_ENV / NEXT_PUBLIC_VERCEL_ENV already say
 * production or preview. APP_ENV (or NEXT_PUBLIC_APP_ENV) overrides it when you want to force a value.
 */
export type AppEnv = 'production' | 'staging' | 'development';

export function appEnv(): AppEnv {
  const raw = (process.env.APP_ENV || process.env.NEXT_PUBLIC_APP_ENV || process.env.VERCEL_ENV || process.env.NEXT_PUBLIC_VERCEL_ENV || '').toLowerCase().trim();
  if (raw === 'production' || raw === 'prod') return 'production';
  if (raw === 'staging' || raw === 'stage' || raw === 'preview') return 'staging';
  if (raw === 'development' || raw === 'dev') return 'development';
  return process.env.NODE_ENV === 'production' ? 'production' : 'development';
}
export const isProd = () => appEnv() === 'production';

/** Live payment keys must never run on the dev / staging site. Returns an error message, or '' when fine. */
export function liveKeyProblem(name: string, value: string | undefined): string {
  if (isProd() || !value) return '';
  return /^sk_live_|^rk_live_/.test(value) ? `${name} is a LIVE key but this is the ${appEnv()} site. Use the test key here.` : '';
}

/** A stored project id must match the environment: the real database only on production, the dev database never on production. */
export function projectMismatch(projectId: string): string {
  const prod = (process.env.PROD_FIREBASE_PROJECT_ID || '').trim();
  const dev = (process.env.DEV_FIREBASE_PROJECT_ID || '').trim();
  if (prod && projectId === prod && !isProd()) return `Refusing to start: the ${appEnv()} site is pointed at the PRODUCTION Firebase project (${projectId}). Use the dev project's keys for Preview / Development in Vercel.`;
  if (dev && projectId === dev && isProd()) return `Refusing to start: the PRODUCTION site is pointed at the DEV Firebase project (${projectId}). Check the Production variables in Vercel.`;
  return '';
}

/**
 * What the dev / staging site may send to real people. Production: everything. Elsewhere: nothing, unless a sink is set
 * (DEV_MAIL_SINK = one inbox that receives every email, DEV_WHATSAPP_SINK = one number that receives every WhatsApp message),
 * or ALLOW_REAL_MESSAGES=true (only for a deliberate test with real customers).
 */
export function outboundTarget(kind: 'email' | 'whatsapp', to: string): { send: boolean; to: string; redirected: boolean } {
  if (isProd() || process.env.ALLOW_REAL_MESSAGES === 'true') return { send: true, to, redirected: false };
  const sink = (kind === 'email' ? process.env.DEV_MAIL_SINK : process.env.DEV_WHATSAPP_SINK) || '';
  return sink.trim() ? { send: true, to: sink.trim(), redirected: true } : { send: false, to, redirected: false };
}
