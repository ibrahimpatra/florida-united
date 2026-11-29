import { withLog } from '@/lib/logger';
import { limited, clientIp } from '@/lib/rate-limit';

import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

async function __POST(req: NextRequest) {
  if (limited(`news:${clientIp(req)}`, 6, 10 * 60_000)) return NextResponse.json({ error: 'Too many requests. Please wait a moment and try again.' }, { status: 429 });
  try {
    const { email, lang } = await req.json();
    const e = String(email || '').trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e) || e.length > 200) return NextResponse.json({ error: 'Invalid email' }, { status: 400 });
    const id = createHash('sha256').update(e).digest('hex').slice(0, 32);
    await getAdminDb().collection('newsletter').doc(id).set(
      { email: e, lang: lang === 'ar' ? 'ar' : 'en', subscribed: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('newsletter error', err);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}

export const POST = withLog('POST', '/api/newsletter', __POST);
