import { Injectable, effect, inject, signal } from '@angular/core';
import { Timestamp, collection, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Session } from './firebase';

export type CodeStatus = 'new' | 'used' | 'revoked' | 'expired';

export interface CodeRow {
  code: string;
  shopName: string;
  phone: string;
  status: CodeStatus;
  createdAt: Date | null;
  expiresAt: Date | null;
  usedAt: Date | null;
  device: string;
}

export const CODE_STATUS_LABEL: Record<CodeStatus, string> = { new: 'Not used yet', used: 'Used', revoked: 'Revoked', expired: 'Expired' };
export const CODE_VALID_DAYS = 7;
const DAY = 86_400_000;
/** No 0/O or 1/I, so a code read out or typed by hand is not confused. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function formatCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** A code that was never used stops working after its expiry date. */
export function shownStatus(stored: string, expiresAt: Date | null, now = Date.now()): CodeStatus {
  if (stored === 'used' || stored === 'revoked') return stored;
  return expiresAt && expiresAt.getTime() < now ? 'expired' : 'new';
}

const date = (v: unknown): Date | null => (v instanceof Timestamp ? v.toDate() : null);

@Injectable({ providedIn: 'root' })
export class Codes {
  private readonly session = inject(Session);
  readonly rows = signal<CodeRow[]>([]);
  readonly error = signal('');
  /** True while the panel is not connected: codes then exist only on this page. */
  readonly isSample = !this.session.configured;

  constructor() {
    if (this.isSample) {
      const ago = (d: number) => new Date(Date.now() - d * DAY);
      this.rows.set([
        { code: 'K7MP4XQD', shopName: 'Sample Sweets', phone: '', status: 'new', createdAt: ago(1), expiresAt: ago(1 - CODE_VALID_DAYS), usedAt: null, device: '' },
        { code: 'T9WZ6HBR', shopName: 'Sample Bakers', phone: '03000000001', status: 'used', createdAt: ago(5), expiresAt: ago(5 - CODE_VALID_DAYS), usedAt: ago(4), device: 'Android 14; Redmi Note 13' },
        { code: 'C3VN8FYA', shopName: 'Sample Dairy', phone: '', status: 'revoked', createdAt: ago(9), expiresAt: ago(2), usedAt: ago(8), device: 'Android 13; SM-A145F' },
        { code: 'M5QJ2LDE', shopName: 'Sample Tandoor', phone: '', status: 'expired', createdAt: ago(12), expiresAt: ago(5), usedAt: null, device: '' },
      ]);
      return;
    }
    let stop: (() => void) | null = null;
    effect(() => {
      stop?.();
      stop = null;
      this.rows.set([]);
      if (!this.session.isAdmin()) return;
      stop = onSnapshot(
        query(collection(this.session.db!, 'codes'), orderBy('createdAt', 'desc')),
        (snap) => {
          this.error.set('');
          this.rows.set(
            snap.docs.map((d) => {
              const v = d.data();
              const expiresAt = date(v['expiresAt']);
              return { code: d.id, shopName: v['shopName'] ?? '', phone: v['phone'] ?? '', status: shownStatus(v['status'], expiresAt), createdAt: date(v['createdAt']), expiresAt, usedAt: date(v['usedAt']), device: v['device'] ?? '' };
            }),
          );
        },
        (e) => this.error.set('Could not read codes: ' + e.code),
      );
    });
  }

  /** Creates a code that nobody has yet, valid for CODE_VALID_DAYS until it is used. */
  async create(shopName: string, phone: string): Promise<string> {
    const expires = new Date(Date.now() + CODE_VALID_DAYS * DAY);
    if (this.isSample) {
      const code = newCode();
      this.rows.update((r) => [{ code, shopName, phone, status: 'new', createdAt: new Date(), expiresAt: expires, usedAt: null, device: '' }, ...r]);
      return code;
    }
    const db = this.session.db!;
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newCode();
      const ref = doc(db, 'codes', code);
      const made = await runTransaction(db, async (tx) => {
        if ((await tx.get(ref)).exists()) return false;
        tx.set(ref, { status: 'new', shopName, phone, createdAt: serverTimestamp(), expiresAt: Timestamp.fromDate(expires), usedBy: null, usedAt: null, device: '' });
        return true;
      });
      if (made) return code;
    }
    throw new Error('Could not make a unique code');
  }

  /** A revoked code can never be used; if it was in use, that phone locks when next online. */
  async revoke(code: string): Promise<void> {
    if (this.isSample) {
      this.rows.update((r) => r.map((x) => (x.code === code ? { ...x, status: 'revoked' } : x)));
      return;
    }
    await updateDoc(doc(this.session.db!, 'codes', code), { status: 'revoked', revokedAt: serverTimestamp() });
  }
}
