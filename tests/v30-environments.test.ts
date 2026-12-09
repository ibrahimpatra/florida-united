import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appEnv, isProd, liveKeyProblem, projectMismatch, outboundTarget } from '../src/lib/app-env';

const KEYS = ['APP_ENV', 'NEXT_PUBLIC_APP_ENV', 'VERCEL_ENV', 'NEXT_PUBLIC_VERCEL_ENV', 'PROD_FIREBASE_PROJECT_ID', 'DEV_FIREBASE_PROJECT_ID', 'DEV_MAIL_SINK', 'DEV_WHATSAPP_SINK', 'ALLOW_REAL_MESSAGES'];
function withEnv(vars: Record<string, string>, fn: () => void) {
  const saved: Record<string, string | undefined> = {}; for (const k of KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
  Object.assign(process.env, vars);
  try { fn(); } finally { for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } }
}

test('appEnv follows Vercel: production, preview = staging, nothing set under test = development', () => {
  withEnv({ VERCEL_ENV: 'production' }, () => { assert.equal(appEnv(), 'production'); assert.ok(isProd()); });
  withEnv({ VERCEL_ENV: 'preview' }, () => { assert.equal(appEnv(), 'staging'); assert.ok(!isProd()); });
  withEnv({}, () => assert.equal(appEnv(), 'development'));
  withEnv({ VERCEL_ENV: 'production', APP_ENV: 'staging' }, () => assert.equal(appEnv(), 'staging'));   // explicit override wins
});

test('live payment keys are refused outside production, test keys and production are fine', () => {
  withEnv({ VERCEL_ENV: 'preview' }, () => { assert.match(liveKeyProblem('STRIPE_SECRET_KEY', 'sk_live_abc'), /LIVE key/); assert.equal(liveKeyProblem('STRIPE_SECRET_KEY', 'sk_test_abc'), ''); });
  withEnv({ VERCEL_ENV: 'production' }, () => assert.equal(liveKeyProblem('STRIPE_SECRET_KEY', 'sk_live_abc'), ''));
});

test('the dev site cannot start against the production Firebase project, and production cannot use the dev one', () => {
  withEnv({ VERCEL_ENV: 'preview', PROD_FIREBASE_PROJECT_ID: 'shop-prod', DEV_FIREBASE_PROJECT_ID: 'shop-dev' }, () => {
    assert.match(projectMismatch('shop-prod'), /PRODUCTION Firebase project/); assert.equal(projectMismatch('shop-dev'), '');
  });
  withEnv({ VERCEL_ENV: 'production', PROD_FIREBASE_PROJECT_ID: 'shop-prod', DEV_FIREBASE_PROJECT_ID: 'shop-dev' }, () => {
    assert.match(projectMismatch('shop-dev'), /DEV Firebase project/); assert.equal(projectMismatch('shop-prod'), '');
  });
  withEnv({ VERCEL_ENV: 'preview' }, () => assert.equal(projectMismatch('anything'), ''));   // guard is off until the ids are set
});

test('dev never messages real customers: skipped, or redirected to the sink', () => {
  withEnv({ VERCEL_ENV: 'production' }, () => assert.deepEqual(outboundTarget('email', 'a@b.c'), { send: true, to: 'a@b.c', redirected: false }));
  withEnv({ VERCEL_ENV: 'preview' }, () => assert.equal(outboundTarget('email', 'a@b.c').send, false));
  withEnv({ VERCEL_ENV: 'preview', DEV_MAIL_SINK: 'me@x.com' }, () => assert.deepEqual(outboundTarget('email', 'a@b.c'), { send: true, to: 'me@x.com', redirected: true }));
  withEnv({ VERCEL_ENV: 'preview', DEV_WHATSAPP_SINK: '96511111111' }, () => assert.equal(outboundTarget('whatsapp', '96522222222').to, '96511111111'));
  withEnv({ VERCEL_ENV: 'preview', ALLOW_REAL_MESSAGES: 'true' }, () => assert.equal(outboundTarget('email', 'a@b.c').to, 'a@b.c'));
});
