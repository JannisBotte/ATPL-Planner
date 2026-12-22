/**
 * The Firebase project behind accounts. These values are public by design (they are in every page that uses
 * Firebase); the data is protected by the project's security rules: each user reaches only users/<own id>/.
 * A build can use another project with VITE_FIREBASE_CONFIG (JSON) and, for tests, VITE_FIREBASE_EMULATOR (host).
 */
import type { FirebaseOptions } from 'firebase/app';

const fromEnv = (): FirebaseOptions | null => {
  try {
    const raw = import.meta.env?.VITE_FIREBASE_CONFIG;
    return raw ? (JSON.parse(raw) as FirebaseOptions) : null;
  } catch {
    return null;
  }
};

/** The planner's own project (Jannis's Firebase project "atpl-planner"). */
const PROJECT: FirebaseOptions | null = {
  apiKey: 'AIzaSyDE-t2FqqEVJgx91Mp3c9f-DvfC-icpCL4',
  authDomain: 'atpl-planner.firebaseapp.com',
  projectId: 'atpl-planner',
  storageBucket: 'atpl-planner.firebasestorage.app',
  messagingSenderId: '781189116577',
  appId: '1:781189116577:web:928bf01a360cc3ea44f6e0',
};

export const FIREBASE_CONFIG: FirebaseOptions | null = fromEnv() ?? PROJECT;
export const accountsAvailable = () => !!FIREBASE_CONFIG;
export const FIREBASE_EMULATOR: string | undefined = import.meta.env?.VITE_FIREBASE_EMULATOR || undefined;
