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

export const app: FirebaseApp =
  getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

export const auth: Auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('[Firebase Auth] Persistence warning:', err);
});

export const db: Firestore = getFirestore(app);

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

/**
 * Startup connectivity validation against Cloud Firestore server.
 */
export async function testFirestoreConnection(): Promise<{ ok: boolean; error?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.error('[Firebase] Cloud Firestore client is offline:', msg);
      return { ok: false, error: msg };
    }
    // Missing/permission-denied on test/connection still confirms server reachability
    return { ok: true };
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
