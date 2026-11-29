import { withLog } from '@/lib/logger';
import { limited, clientIp } from '@/lib/rate-limit';

import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { sendWelcomeEmail } from '@/lib/email';
import { findUserByEmail } from '@/lib/user-lookup';

async function __POST(req: NextRequest) {
  if (limited(`reg:${clientIp(req)}`, 8, 10 * 60_000)) return NextResponse.json({ error: 'Too many requests. Please wait a moment and try again.' }, { status: 429 });
  try {
    const body = await req.json();
    const { name, password, phone } = body;
    const email = String(body?.email || '').trim().toLowerCase();   // always stored in lower case (login and reset match it that way)

    if (!name || !email || !password) {
      return NextResponse.json({ error: 'All fields required' }, { status: 400 });
    }

    if (password.length < 8) {
      return NextResponse.json({ error: 'Password must be at least 8 characters' }, { status: 400 });
    }

    const db = getAdminDb();
    const adminAuth = getAdminAuth();

    // Check Firestore for existing user
    const existing = await findUserByEmail(db, email);
    if (existing) {
      return NextResponse.json({ error: 'Email already registered' }, { status: 409 });
    }

    // Also check Firebase Auth
    try {
      await adminAuth.getUserByEmail(email);
      return NextResponse.json({ error: 'Email already registered' }, { status: 409 });
    } catch {
      // user-not-found is expected — continue
    }

    // 1. Create in Firebase Authentication (shows in Auth tab)
    const firebaseUser = await adminAuth.createUser({
      email,
      password,
      displayName: name,
      phoneNumber: phone ? (phone.startsWith('+') ? phone : `+${phone}`) : undefined,
      disabled: false,
    });

    // 2. Save full profile to Firestore users collection
    // Use the Firebase Auth UID as the Firestore doc ID so they stay in sync
    const hashed = await bcrypt.hash(password, 12);
    const now = new Date().toISOString();

    await db.collection('users').doc(firebaseUser.uid).set({
      uid: firebaseUser.uid,
      email,
      displayName: name,
      phone: phone || null,
      password: hashed,           // kept for NextAuth credentials login
      role: 'customer',
      isActive: true,
      photoURL: null,
      addresses: [],
      createdAt: now,
      updatedAt: now,
    });

    // 3. Send welcome email (non-blocking — won't fail registration if email fails)
    sendWelcomeEmail(email, name).catch(() => {
      console.warn('Welcome email failed — check EMAIL_USER and EMAIL_PASSWORD in .env.local');
    });

    return NextResponse.json({ success: true, message: 'Account created successfully' });
  } catch (err: any) {
    console.error('Register error:', err);

    // Return Firebase Auth specific errors as readable messages
    if (err?.errorInfo?.code === 'auth/email-already-exists') {
      return NextResponse.json({ error: 'Email already registered' }, { status: 409 });
    }
    if (err?.errorInfo?.code === 'auth/invalid-email') {
      return NextResponse.json({ error: 'Invalid email address' }, { status: 400 });
    }
    if (err?.errorInfo?.code === 'auth/weak-password') {
      return NextResponse.json({ error: 'Password is too weak' }, { status: 400 });
    }

    const code = err?.errorInfo?.code || err?.code;
    if (code === 'auth/invalid-phone-number') return NextResponse.json({ error: 'Phone number is not valid. Use 8 digits, e.g. 55512345.' }, { status: 400 });
    if (code === 'auth/phone-number-already-exists') return NextResponse.json({ error: 'This phone number is already registered.' }, { status: 409 });

    // Setup problems (wrong keys, Firestore / Authentication not enabled) are shown to you in development only.
    let hint = '';
    const msg = String(err?.message || '');
    if (/credentials are missing/i.test(msg)) hint = 'Firebase Admin keys are missing in .env.local (FIREBASE_ADMIN_PROJECT_ID / CLIENT_EMAIL / PRIVATE_KEY).';
    else if (/PEM|private key|DECODER|invalid_grant|unauthenticated|UNAUTHENTICATED/i.test(msg) || code === 16) hint = 'FIREBASE_ADMIN_PRIVATE_KEY or CLIENT_EMAIL is wrong. Re-copy them from the service account JSON.';
    else if (code === 'auth/configuration-not-found' || /CONFIGURATION_NOT_FOUND/.test(msg)) hint = 'Firebase Authentication is not enabled. Firebase Console > Build > Authentication > Get started.';
    else if (code === 5 || /NOT_FOUND/.test(msg)) hint = 'Firestore database does not exist yet. Firebase Console > Build > Firestore Database > Create database.';
    else if (code === 7 || /PERMISSION_DENIED/.test(msg)) hint = 'The service account is not allowed to use Firestore/Auth for this project (wrong project ID or key from another project).';
    return NextResponse.json({ error: 'Registration failed. Please try again.', ...(process.env.NODE_ENV !== 'production' ? { hint: hint || msg.slice(0, 300) } : {}) }, { status: 500 });
  }
}

export const POST = withLog('POST', '/api/auth/register', __POST);
