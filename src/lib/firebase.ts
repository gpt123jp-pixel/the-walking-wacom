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
  enableNetwork,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
} from 'firebase/firestore';
import { formatFriendlyFirestoreError, isFirestoreQuotaError } from './firestoreQuota';

export const firebaseConfig = {
  apiKey: 'AIzaSyCjq7DDZViT57NuSlGRoiXPawGBa-sperI',
  authDomain: 'the-walking-wacom.firebaseapp.com',
  projectId: 'the-walking-wacom',
  storageBucket: 'the-walking-wacom.firebasestorage.app',
  messagingSenderId: '1044533819351',
  appId: '1:1044533819351:web:05c43cdf09d15de4257d92',
  measurementId: 'G-QZ2WQ7PLYJ',
};

export const app: FirebaseApp =
  getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

export const auth: Auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('[Firebase Auth] Persistence warning:', err);
});

function createFirestoreInstance(firebaseApp: FirebaseApp): Firestore {
  try {
    return initializeFirestore(firebaseApp, {
      experimentalForceLongPolling: true,
      localCache: memoryLocalCache(),
      ignoreUndefinedProperties: true,
    });
  } catch {
    return getFirestore(firebaseApp);
  }
}

export const db: Firestore = createFirestoreInstance(app);

export const googleProvider: GoogleAuthProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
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
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

export async function ensureFirestoreOnline(): Promise<void> {
  try {
    await enableNetwork(db);
  } catch {
    // Non-fatal if network is already active or browser is offline
  }
}

let sessionConnectionVerified = false;

/**
 * Startup connectivity validation against Cloud Firestore server.
 * Runs at most once per browser session (zero extra reads on reconnects) and never retries on Quota Exceeded.
 */
export async function testFirestoreConnection(): Promise<{ ok: boolean; error?: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, error: 'Thiết bị đang ngoại tuyến (Offline).' };
  }
  if (sessionConnectionVerified) {
    return { ok: true };
  }

  try {
    await ensureFirestoreOnline();
    await getDocFromServer(doc(db, 'test', 'connection'));
    sessionConnectionVerified = true;
    return { ok: true };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return { ok: false, error: formatFriendlyFirestoreError(error) };
    }
    const msg = error instanceof Error ? error.message : String(error);
    const isOfflineErr =
      msg.includes('the client is offline') ||
      msg.toLowerCase().includes('network') ||
      msg.toLowerCase().includes('unavailable');

    if (!isOfflineErr) {
      // Missing/permission-denied on test/connection confirms live server reachability
      sessionConnectionVerified = true;
      return { ok: true };
    }

    console.warn('[Firebase] Cloud Firestore client appears offline:', msg);
    return { ok: false, error: msg };
  }
}

export async function signInAnonymousUser(): Promise<User> {
  if (auth.currentUser) return auth.currentUser;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

/**
 * Optional Google Sign-In via popup (iframe-safe).
 * Upgrades anonymous account via linkWithPopup when possible, otherwise signs in directly.
 */
export async function signInWithGoogleOptional(): Promise<User> {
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
}

export async function signOutCurrentUser(): Promise<void> {
  await signOut(auth);
}
