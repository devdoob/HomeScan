/**
 * Firebase web app config (Project settings > Your apps > Web app). Not a secret:
 * the Firestore rules in taaza/firebase/firestore.rules protect the data.
 * While apiKey is empty, activation is skipped so development builds still run.
 */
export const FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};
