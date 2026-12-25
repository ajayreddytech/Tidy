import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider, connectAuthEmulator, getAuth, signInWithCredential, signInWithPopup, signInWithRedirect, signOut,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence, connectFirestoreEmulator, initializeFirestore, persistentLocalCache,
  persistentMultipleTabManager, terminate, waitForPendingWrites,
} from 'firebase/firestore';

const env = import.meta.env;
const emulated = import.meta.env.VITE_EMULATORS === '1';
const config = emulated
  ? { apiKey: 'demo', authDomain: 'localhost', projectId: 'demo-task-pages' }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    };

export const configured = Boolean(config.apiKey && config.authDomain && config.projectId);

// A placeholder key lets the module load so the app can show its setup screen.
const app = initializeApp(configured ? config : { apiKey: 'missing', projectId: 'missing' });
export const auth = getAuth(app);

// Kept on the device too, so the app opens offline and syncs once back online.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

if (emulated) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export async function signIn() {
  if (emulated) {
    const sub = new URLSearchParams(location.search).get('as') ?? 'tester';
    await signInWithCredential(auth, GoogleAuthProvider.credential(
      JSON.stringify({ sub, email: `${sub}@example.com`, email_verified: true })));
    return;
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    // A blocked pop-up (common with extensions or strict browser settings): sign in on the page itself instead.
    if (String((e as { code?: string })?.code ?? '').includes('popup-blocked')) {
      await signInWithRedirect(auth, provider);
      return;
    }
    throw e;
  }
}

/** Sign out and remove this device's copy, but never while changes are still unsent. */
export async function leave() {
  const sent = await Promise.race([
    waitForPendingWrites(db).then(() => true),
    new Promise<boolean>(r => setTimeout(() => r(false), 6000)),
  ]);
  if (!sent) throw new Error('Some changes have not synced yet. Connect to the internet, then sign out.');
  await signOut(auth);
  await terminate(db);
  await clearIndexedDbPersistence(db).catch(() => {}); // refused while another tab is open
  location.replace(location.pathname + location.search);
}
