import { withLog } from '@/lib/logger';
import { limited, clientIp } from '@/lib/rate-limit';

import { NextRequest, NextResponse } from 'next/server';
import { sendContactEmail } from '@/lib/email';
async function __POST(req: NextRequest) {
  if (limited(`contact:${clientIp(req)}`, 5, 10 * 60_000)) return NextResponse.json({ error: 'Too many requests. Please wait a moment and try again.' }, { status: 429 });
  const { name, email, subject, message } = await req.json();
  if (!name || !email || !message) return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
  try { await sendContactEmail(name, email, subject || 'Contact Form', message); return NextResponse.json({ success: true }); }
  catch { return NextResponse.json({ error: 'Failed to send' }, { status: 500 }); }
}

export const POST = withLog('POST', '/api/contact', __POST);
