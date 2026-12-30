/**
 * Accounts through Firebase: sign-in (email link, Google, email and password) and the one document per user
 * that holds the planner data. The SDK is loaded only when accounts are used, so the planner stays as light
 * as before for everyone else. Nothing here holds a password: Firebase keeps the sign-in in this browser.
 */
import type { FirebaseApp } from 'firebase/app';
import type { Auth, User } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore/lite';
import type { CloudDoc } from './cloudData';
import type { CloudStore } from './accountSync';
import type { InboxDoc, InboxStore } from './inbox';
import type { QuestionsDoc, QuestionsStore } from './questions';
import { FIREBASE_CONFIG, FIREBASE_EMULATOR } from './firebaseConfig';

interface Fb {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  a: typeof import('firebase/auth');
  f: typeof import('firebase/firestore/lite');
}

let loading: Promise<Fb> | null = null;

/** Loads the SDK once and waits until it knows who is signed in. */
export function fb(): Promise<Fb> {
  if (!FIREBASE_CONFIG) return Promise.reject(new Error('Accounts are not set up for this planner.'));
  loading ??= (async () => {
    const [{ initializeApp }, a, f] = await Promise.all([
      import('firebase/app'),
      import('firebase/auth'),
      import('firebase/firestore/lite'),
    ]);
    const app = initializeApp(FIREBASE_CONFIG!);
    const auth = a.initializeAuth(app, {
      persistence: [a.indexedDBLocalPersistence, a.browserLocalPersistence],
      popupRedirectResolver: a.browserPopupRedirectResolver,
    });
    const db = f.getFirestore(app);
    if (FIREBASE_EMULATOR) {
      a.connectAuthEmulator(auth, `http://${FIREBASE_EMULATOR}:9099`, { disableWarnings: true });
      f.connectFirestoreEmulator(db, FIREBASE_EMULATOR, 8080);
    }
    await auth.authStateReady();
    return { app, auth, db, a, f };
  })();
  loading.catch(() => (loading = null));
  return loading;
}

export async function signedInUser(): Promise<User | null> {
  return (await fb()).auth.currentUser;
}

/** Calls `fn` with the signed-in user (or null) now and on every change. */
export async function watchUser(fn: (u: User | null) => void): Promise<() => void> {
  const { a, auth } = await fb();
  return a.onAuthStateChanged(auth, fn);
}

/** The planner's address without its page (#/…): where the email link leads back to. */
const home = () => location.origin + location.pathname;
const LINK_EMAIL = 'atplPlanner.linkEmail';

export async function sendSignInLink(email: string) {
  const { a, auth } = await fb();
  await a.sendSignInLinkToEmail(auth, email, { url: home(), handleCodeInApp: true });
  localStorage.setItem(LINK_EMAIL, email);
}

/** True when this page was opened from a sign-in link (checked without loading the SDK). */
export const openedFromLink = () => /[?&]mode=signIn\b/.test(location.search) && /[?&]oobCode=/.test(location.search);

/**
 * Completes sign-in from an email link. `email` is needed when the link is opened in another browser than
 * the one that asked for it. Returns 'need-email' then.
 */
export async function finishSignInLink(email?: string): Promise<'done' | 'need-email' | 'none'> {
  const { a, auth } = await fb();
  if (!a.isSignInWithEmailLink(auth, location.href)) return 'none';
  const mail = email ?? localStorage.getItem(LINK_EMAIL);
  if (!mail) return 'need-email';
  await a.signInWithEmailLink(auth, mail, location.href);
  localStorage.removeItem(LINK_EMAIL);
  // the link's code is used up: take it out of the address
  history.replaceState(null, '', home() + (location.hash || '#/'));
  return 'done';
}

export async function signInWithGoogle() {
  const { a, auth } = await fb();
  await a.signInWithPopup(auth, new a.GoogleAuthProvider());
}

export async function signInWithPassword(email: string, password: string) {
  const { a, auth } = await fb();
  await a.signInWithEmailAndPassword(auth, email, password);
}

export async function createWithPassword(email: string, password: string) {
  const { a, auth } = await fb();
  await a.createUserWithEmailAndPassword(auth, email, password);
}

export async function resetPassword(email: string) {
  const { a, auth } = await fb();
  await a.sendPasswordResetEmail(auth, email, { url: home() });
}

export async function signOutAccount() {
  const { a, auth } = await fb();
  await a.signOut(auth);
}

/** The signed-in user's planner document. */
export async function cloudStore(): Promise<CloudStore & { remove(): Promise<void> }> {
  const { auth, db, f } = await fb();
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const ref = f.doc(db, 'users', user.uid, 'data', 'planner');
  return {
    read: async () => {
      const s = await f.getDoc(ref);
      return s.exists() ? (s.data() as CloudDoc) : null;
    },
    write: (doc, seen) =>
      f.runTransaction(db, async (t) => {
        const now = await t.get(ref);
        if ((now.exists() ? (now.data() as CloudDoc).writtenAt : undefined) !== seen) return false;
        t.set(ref, doc);
        return true;
      }),
    remove: () => f.deleteDoc(ref),
  };
}

/** The signed-in user's reminder settings (src/push/pushFile.ts), kept as text beside the planner data. */
export async function pushStore(): Promise<{
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
  remove(): Promise<void>;
}> {
  const { auth, db, f } = await fb();
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in first: reminders are kept in your account.');
  const ref = f.doc(db, 'users', user.uid, 'data', 'push');
  return {
    read: async () => {
      const s = await f.getDoc(ref);
      const t = s.exists() ? s.data().text : null;
      return typeof t === 'string' ? t : null;
    },
    write: (text) => f.setDoc(ref, { text, updatedAt: new Date().toISOString() }),
    remove: () => f.deleteDoc(ref),
  };
}

/** Results waiting for your yes (inbox.ts), beside the planner data. */
export async function inboxStore(): Promise<InboxStore> {
  const { auth, db, f } = await fb();
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const ref = f.doc(db, 'users', user.uid, 'data', 'inbox');
  return {
    read: async () => {
      const s = await f.getDoc(ref);
      return s.exists() ? (s.data() as InboxDoc) : null;
    },
    write: (d) => f.setDoc(ref, d),
    remove: () => f.deleteDoc(ref),
  };
}

/** How well each question sits (questions.ts), beside the planner data. */
export async function questionsStore(): Promise<QuestionsStore> {
  const { auth, db, f } = await fb();
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  const ref = f.doc(db, 'users', user.uid, 'data', 'questions');
  return {
    read: async () => {
      const s = await f.getDoc(ref);
      return s.exists() ? (s.data() as QuestionsDoc) : null;
    },
    write: (doc, seen) =>
      f.runTransaction(db, async (t) => {
        const now = await t.get(ref);
        if ((now.exists() ? (now.data() as QuestionsDoc).writtenAt : undefined) !== seen) return false;
        t.set(ref, doc);
        return true;
      }),
    remove: () => f.deleteDoc(ref),
  };
}

/** Deletes the planner data in the account, then the account itself. */
export async function deleteAccount() {
  const { a, auth } = await fb();
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  await (await cloudStore()).remove();
  await (await pushStore()).remove();
  await (await inboxStore()).remove();
  await (await questionsStore()).remove();
  await a.deleteUser(user);
}

/** Firebase's error codes in plain words. */
export function accountError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const words: Record<string, string> = {
    'auth/invalid-email': 'That email address does not look right.',
    'auth/invalid-credential': 'Email or password is wrong.',
    'auth/wrong-password': 'Email or password is wrong.',
    'auth/user-not-found': 'There is no account with this email yet: create one.',
    'auth/email-already-in-use': 'There is already an account with this email: sign in instead (or use “Forgot password”).',
    'auth/weak-password': 'Choose a password with at least 6 characters.',
    'auth/too-many-requests': 'Too many tries: wait a few minutes.',
    'auth/popup-closed-by-user': 'The Google window was closed before signing in.',
    'auth/popup-blocked': 'The browser blocked the Google window: allow pop-ups for this page, or sign in with email.',
    'auth/network-request-failed': 'No connection: try again when you are online.',
    'auth/requires-recent-login': 'For this, sign out and in again first (it must be a fresh sign-in).',
    'auth/invalid-action-code': 'This sign-in link is used up or too old: ask for a new one.',
    'auth/expired-action-code': 'This sign-in link is too old: ask for a new one.',
    'auth/account-exists-with-different-credential': 'This email already signs in another way: use that (email link or password).',
    'permission-denied': 'The account’s data could not be reached (permission denied).',
    unavailable: 'No connection to the account: sync continues when you are online.',
  };
  return words[code] ?? (e instanceof Error ? e.message : 'Something went wrong.');
}
