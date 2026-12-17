import { Injectable, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { FIREBASE_CONFIG } from './firebase-config';

export type ActivationResult = 'ok' | 'invalid' | 'used' | 'revoked' | 'expired' | 'offline' | 'locked';

export const CODE_LENGTH = 8;
const KEY = 'taaza.activation';
const TRIES_KEY = 'taaza.activation.tries';
const MAX_WRONG = 5;
const LOCK_MS = 60_000;

/** Codes are typed by hand: ignore case, spaces and dashes. */
export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

export function formatCode(code: string): string {
  return code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

function deviceLabel(): string {
  const m = /Android [^;)]+;\s*([^;)]+)/.exec(navigator.userAgent);
  return (m ? `${m[0]}` : navigator.userAgent).slice(0, 200);
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject({ code: 'timeout' }), ms))]);
}

/**
 * One-time activation. The APK is handed out by hand, so it runs only after a code that the
 * admin panel created has been claimed for this install. The server (Firestore rules) decides;
 * this class only asks and remembers the answer.
 */
@Injectable({ providedIn: 'root' })
export class Activation {
  readonly configured = !!FIREBASE_CONFIG.apiKey;
  /** True when this install may be used. Always true in builds without a Firebase config. */
  readonly active = signal(!this.configured);
  private code = '';
  private at = '';
  private handle: Promise<{ auth: typeof import('firebase/auth'); fs: typeof import('firebase/firestore'); a: import('firebase/auth').Auth; db: import('firebase/firestore').Firestore }> | null = null;

  async load(): Promise<void> {
    if (!this.configured) return;
    const { value } = await Preferences.get({ key: KEY });
    if (!value) return;
    try {
      const saved = JSON.parse(value) as { code: string; at?: string };
      this.code = saved.code;
      this.at = saved.at ?? '';
      this.active.set(!!this.code);
    } catch {
      this.active.set(false);
    }
    if (this.active()) void this.recheck();
  }

  /** The claimed code and when it was claimed; empty strings before activation. */
  info(): { code: string; at: string } {
    return { code: this.code, at: this.at };
  }

  /** Firestore access as this install, for syncing the shop summary. */
  async session() {
    const { fs, db } = await this.fb();
    return { fs, db, uid: await this.uid() };
  }

  /** Seconds left before another try is allowed after too many wrong codes. */
  lockedFor(): number {
    const t = this.tries();
    return Math.max(0, Math.ceil((t.until - Date.now()) / 1000));
  }

  async activate(raw: string): Promise<ActivationResult> {
    if (this.lockedFor() > 0) return 'locked';
    const code = normalizeCode(raw);
    if (code.length !== CODE_LENGTH) return 'invalid';
    let result: ActivationResult;
    try {
      result = await withTimeout(this.claim(code), 20_000);
    } catch (e) {
      console.error('activation failed', e);
      result = (e as { code?: string }).code === 'permission-denied' ? 'used' : 'offline';
    }
    if (result === 'ok') {
      this.code = code;
      this.at = new Date().toISOString();
      await Preferences.set({ key: KEY, value: JSON.stringify({ code, at: this.at }) });
      localStorage.removeItem(TRIES_KEY);
      this.active.set(true);
    } else if (result === 'invalid') {
      const t = this.tries();
      const fails = t.fails + 1;
      localStorage.setItem(TRIES_KEY, JSON.stringify(fails >= MAX_WRONG ? { fails: 0, until: Date.now() + LOCK_MS } : { fails, until: 0 }));
    }
    return result;
  }

  private tries(): { fails: number; until: number } {
    try {
      return { fails: 0, until: 0, ...(JSON.parse(localStorage.getItem(TRIES_KEY) ?? '{}') as object) };
    } catch {
      return { fails: 0, until: 0 };
    }
  }

  private fb() {
    this.handle ??= (async () => {
      const [{ initializeApp }, auth, fs] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
      const app = initializeApp(FIREBASE_CONFIG);
      // initializeAuth (not getAuth): getAuth can stall inside a Capacitor WebView.
      const a = auth.initializeAuth(app, { persistence: auth.indexedDBLocalPersistence });
      return { auth, fs, a, db: fs.getFirestore(app) };
    })();
    return this.handle;
  }

  /** The anonymous sign-in id is this install's identity. Clearing app data makes a new one. */
  private async uid(): Promise<string> {
    const { auth, a } = await this.fb();
    await a.authStateReady();
    return (a.currentUser ?? (await auth.signInAnonymously(a)).user).uid;
  }

  private async claim(code: string): Promise<ActivationResult> {
    const { fs, db } = await this.fb();
    const uid = await this.uid();
    const ref = fs.doc(db, 'codes', code);
    return fs.runTransaction(db, async (tx): Promise<ActivationResult> => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return 'invalid';
      const d = snap.data();
      if (d['status'] === 'used') return d['usedBy'] === uid ? 'ok' : 'used';
      if (d['status'] !== 'new') return 'revoked';
      if (typeof d['expiresAt']?.toMillis === 'function' && d['expiresAt'].toMillis() < Date.now()) return 'expired';
      tx.update(ref, { status: 'used', usedBy: uid, usedAt: fs.serverTimestamp(), device: deviceLabel() });
      return 'ok';
    });
  }

  /**
   * When online, lock the app again if the admin revoked or deleted this code.
   * Any failure (offline, timeout) leaves the app usable: shops must not be locked out by bad signal.
   */
  private async recheck(): Promise<void> {
    try {
      const { fs, db } = await this.fb();
      await this.uid();
      const snap = await withTimeout(fs.getDoc(fs.doc(db, 'codes', this.code)), 20_000);
      if (snap.exists() && snap.data()['status'] === 'used') return;
      await Preferences.remove({ key: KEY });
      this.code = '';
      this.active.set(false);
    } catch {
      /* stay active */
    }
  }
}
