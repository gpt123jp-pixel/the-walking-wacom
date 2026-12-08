import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  linkWithPopup,
  setPersistence,
  signInAnonymously,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyCjq7DDZViT57NuSlGRoiXPawGBa-sperI',
  authDomain: 'the-walking-wacom.firebaseapp.com',
  projectId: 'the-walking-wacom',
  storageBucket: 'the-walking-wacom.firebasestorage.app',
  messagingSenderId: '1044533819351',
  appId: '1:1044533819351:web:05c43cdf09d15de4257d92',
  measurementId: 'G-QZ2WQ7PLYJ',
};

function hasValidFirebaseConfig(): boolean {
  const { apiKey, projectId, appId } = firebaseConfig;
  if (!apiKey || !projectId || !appId) return false;
  const invalidMarkers = ['YOUR_', 'REPLACE_', 'PLACEHOLDER', 'MY_FIREBASE'];
  return !invalidMarkers.some(
    (m) =>
      apiKey.toUpperCase().includes(m) ||
      projectId.toUpperCase().includes(m) ||
      appId.toUpperCase().includes(m)
  );
}

export const isFirebaseConfigured = hasValidFirebaseConfig();

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;

if (isFirebaseConfigured) {
  try {
    appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    authInstance = getAuth(appInstance);
    setPersistence(authInstance, browserLocalPersistence).catch(() => {
      // fallback to default memory/session persistence if browser restricts storage
    });
    dbInstance = getFirestore(appInstance);
    googleProviderInstance = new GoogleAuthProvider();
    googleProviderInstance.setCustomParameters({ prompt: 'select_account' });
  } catch (err) {
    console.warn('[Firebase] Initialization skipped; falling back to localStorage:', err);
    appInstance = null;
    authInstance = null;
    dbInstance = null;
  }
}

export const app = appInstance;
export const auth = authInstance;
export const db = dbInstance;
export const googleProvider = googleProviderInstance;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.warn('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

/**
 * Startup connectivity check against Firestore server.
 * Returns true if Firestore responds (even if doc doesn't exist), false if offline/misconfigured.
 */
export async function testFirestoreConnection(): Promise<boolean> {
  if (!db) return false;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.warn('[Firebase] Firestore appears offline; falling back to localStorage.');
      return false;
    }
    // Permission-denied on test/connection still indicates the server is reachable,
    // while actual collection listeners will validate collection-level permissions.
    return !msg.includes('unavailable') && !msg.includes('invalid-api-key');
  }
}

export async function signInAnonymousUser(): Promise<User | null> {
  if (!auth) return null;
  if (auth.currentUser) return auth.currentUser;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

/**
 * Optional Google Sign-In via popup (iframe-safe).
 * If currently signed in anonymously, attempts to link first; if Google account already exists, signs in directly.
 */
export async function signInWithGoogleOptional(): Promise<User | null> {
  if (!auth || !googleProvider) return null;
  try {
    if (auth.currentUser && auth.currentUser.isAnonymous) {
      try {
        const linked = await linkWithPopup(auth.currentUser, googleProvider);
        return linked.user;
      } catch (linkErr: unknown) {
        const code = (linkErr as { code?: string })?.code || '';
        if (
          code === 'auth/credential-already-in-use' ||
          code === 'auth/email-already-in-use' ||
          code === 'auth/provider-already-linked'
        ) {
          const cred = await signInWithPopup(auth, googleProvider);
          return cred.user;
        }
        throw linkErr;
      }
    }
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err) {
    console.warn('[Firebase Auth] Google Sign-In cancelled or failed:', err);
    throw err;
  }
}

export async function signOutCurrentUser(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}
