import { Injectable, computed, signal } from '@angular/core';
import { initializeApp } from 'firebase/app';
import { Auth, GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';

/**
 * Firebase web app config: the same values as mobile/src/app/core/firebase-config.ts.
 * Not a secret. While apiKey is empty the panel shows sample data only.
 */
export const FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

/** Must match the list in taaza/firebase/firestore.rules; the rules are what enforce it. */
export const ADMIN_EMAILS = ['usman.azam173@gmail.com'];

@Injectable({ providedIn: 'root' })
export class Session {
  readonly configured = !!FIREBASE_CONFIG.apiKey;
  readonly ready = signal(!this.configured);
  readonly email = signal<string | null>(null);
  readonly isAdmin = computed(() => ADMIN_EMAILS.includes(this.email() ?? ''));
  readonly error = signal('');
  readonly db: Firestore | null = null;
  private readonly auth: Auth | null = null;

  constructor() {
    if (!this.configured) return;
    const app = initializeApp(FIREBASE_CONFIG);
    this.auth = getAuth(app);
    this.db = getFirestore(app);
    onAuthStateChanged(this.auth, (u) => {
      this.email.set(u?.email ?? null);
      this.ready.set(true);
    });
  }

  async signIn(): Promise<void> {
    this.error.set('');
    try {
      await signInWithPopup(this.auth!, new GoogleAuthProvider());
    } catch (e) {
      this.error.set('Sign-in did not finish: ' + ((e as { code?: string }).code ?? 'unknown error'));
    }
  }

  signOut(): void {
    if (this.auth) void signOut(this.auth);
  }
}
