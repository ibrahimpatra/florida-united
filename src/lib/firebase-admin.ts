// src/lib/firebase-admin.ts
import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { getAuth, Auth } from 'firebase-admin/auth';
import { getStorage, Storage } from 'firebase-admin/storage';
import { log } from './logger';
import { projectMismatch, appEnv } from './app-env';
import './read-meter';   // counts database reads per route (Admin > Read meter)

let adminApp: App;
let adminDb: Firestore;
let adminAuth: Auth;
let adminStorage: Storage;

function getAdminApp(): App {
  if (adminApp) return adminApp;

  if (getApps().length > 0) {
    adminApp = getApps()[0];
    return adminApp;
  }

  // Support both naming conventions in .env
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_ADMIN_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  const clientEmail =
    process.env.FIREBASE_CLIENT_EMAIL ||
    process.env.FIREBASE_ADMIN_CLIENT_EMAIL;

  const privateKey = (
    process.env.FIREBASE_PRIVATE_KEY ||
    process.env.FIREBASE_ADMIN_PRIVATE_KEY ||
    ''
  ).replace(/\\n/g, '\n');

  const storageBucket =
    process.env.FIREBASE_STORAGE_BUCKET ||
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;

  const mismatch = projectId ? projectMismatch(projectId) : '';
  if (mismatch) { log.error('firebase', mismatch); throw new Error(mismatch); }
  if (!projectId || !clientEmail || !privateKey) {
    log.error('firebase', 'Admin credentials missing - set them in .env.local (or Vercel > Settings > Environment Variables) and restart', {
      project_id_found: !!projectId, client_email_found: !!clientEmail, key_found: !!privateKey,
    });
    throw new Error(
      'Firebase Admin credentials are missing. Add these to your .env file:\n' +
      '  FIREBASE_PROJECT_ID=your-project-id\n' +
      '  FIREBASE_CLIENT_EMAIL=your-service-account@project.iam.gserviceaccount.com\n' +
      '  FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\\n...\\n-----END PRIVATE KEY-----\\n"\n' +
      'Download the service account JSON from Firebase Console → Project Settings → Service Accounts.'
    );
  }

  log.info('firebase', `connected to project ${projectId} (${appEnv()})`);
  adminApp = initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
    storageBucket,
  });

  return adminApp;
}

/** Test seam: lets the unit tests run the real order engine against an in-memory database. */
export function __setAdminDbForTests(db: any) { adminDb = db; }

export function getAdminDb(): Firestore {
  if (!adminDb) adminDb = getFirestore(getAdminApp());
  return adminDb;
}

export function getAdminAuth(): Auth {
  if (!adminAuth) adminAuth = getAuth(getAdminApp());
  return adminAuth;
}

export function getAdminStorage(): Storage {
  if (!adminStorage) adminStorage = getStorage(getAdminApp());
  return adminStorage;
}