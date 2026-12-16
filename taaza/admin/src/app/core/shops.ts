import { Injectable, signal } from '@angular/core';

/** One row per shop, mirroring `users/{uid}/shops/{shopId}` in the build plan. */
export interface ShopRow {
  id: string;
  name: string;
  owner: string;
  businessType: string;
  city: string;
  whatsappNumber: string;
  channelLink: string;
  channelFollowers: number | null;
  createdAt: string;
  onboardingDone: boolean;
  itemCount: number;
  photoCount: number;
  postCount: number;
  sharesOpened: number;
  lastPostAt: string | null;
  lastShareAt: string | null;
  currentStreak: number;
}

export type Status = 'active' | 'slipping' | 'inactive' | 'never' | 'onboarding';

export const STATUS_LABEL: Record<Status, string> = {
  active: 'Active',
  slipping: 'Slipping',
  inactive: 'Inactive',
  never: 'Never posted',
  onboarding: 'In onboarding',
};

const DAY = 86_400_000;

export function daysSince(iso: string | null, now = Date.now()): number | null {
  return iso ? Math.floor((now - new Date(iso).getTime()) / DAY) : null;
}

/**
 * Status comes from the last confirmed post. A shop that opened the share sheet recently
 * but never tapped "Posted" is treated as probably active, not inactive.
 */
export function statusOf(s: ShopRow, now = Date.now()): Status {
  if (!s.onboardingDone) return 'onboarding';
  const last = daysSince(s.lastPostAt ?? s.lastShareAt, now);
  if (last === null) return 'never';
  if (last <= 2) return 'active';
  if (last <= 6) return 'slipping';
  return 'inactive';
}

function ago(days: number, hour = 9): string {
  const d = new Date(Date.now() - days * DAY);
  d.setHours(hour, 30, 0, 0);
  return d.toISOString();
}

/** Made-up shops so the panel can be built and reviewed before the server exists. */
const SAMPLE: ShopRow[] = [
  { id: 's1', name: 'Sample Bakers', owner: 'Sample owner 1', businessType: 'Bakery', city: 'Islamabad', whatsappNumber: '+923000000001', channelLink: 'https://whatsapp.com/channel/sample1', channelFollowers: 212, createdAt: ago(21), onboardingDone: true, itemCount: 14, photoCount: 11, postCount: 18, sharesOpened: 20, lastPostAt: ago(0), lastShareAt: ago(0), currentStreak: 6 },
  { id: 's2', name: 'Sample Sweets', owner: 'Sample owner 2', businessType: 'Sweets', city: 'Rawalpindi', whatsappNumber: '+923000000002', channelLink: 'https://whatsapp.com/channel/sample2', channelFollowers: 87, createdAt: ago(18), onboardingDone: true, itemCount: 9, photoCount: 9, postCount: 11, sharesOpened: 13, lastPostAt: ago(1), lastShareAt: ago(1), currentStreak: 3 },
  { id: 's3', name: 'Sample Tandoor', owner: 'Sample owner 3', businessType: 'Tandoor and naan', city: 'Islamabad', whatsappNumber: '+923000000003', channelLink: '', channelFollowers: null, createdAt: ago(15), onboardingDone: true, itemCount: 5, photoCount: 0, postCount: 4, sharesOpened: 6, lastPostAt: ago(4), lastShareAt: ago(4), currentStreak: 0 },
  { id: 's4', name: 'Sample Dairy', owner: 'Sample owner 4', businessType: 'Dairy', city: 'Lahore', whatsappNumber: '+923000000004', channelLink: 'https://whatsapp.com/channel/sample4', channelFollowers: 31, createdAt: ago(14), onboardingDone: true, itemCount: 6, photoCount: 2, postCount: 2, sharesOpened: 2, lastPostAt: ago(11), lastShareAt: ago(11), currentStreak: 0 },
  { id: 's5', name: 'Sample Fast Food', owner: 'Sample owner 5', businessType: 'Fast food', city: 'Lahore', whatsappNumber: '+923000000005', channelLink: '', channelFollowers: null, createdAt: ago(9), onboardingDone: true, itemCount: 7, photoCount: 0, postCount: 0, sharesOpened: 0, lastPostAt: null, lastShareAt: null, currentStreak: 0 },
  { id: 's6', name: 'Sample Juice Corner', owner: 'Sample owner 6', businessType: 'Juice corner', city: 'Karachi', whatsappNumber: '+923000000006', channelLink: '', channelFollowers: null, createdAt: ago(2), onboardingDone: false, itemCount: 0, photoCount: 0, postCount: 0, sharesOpened: 0, lastPostAt: null, lastShareAt: null, currentStreak: 0 },
  { id: 's7', name: 'Sample Home Kitchen', owner: 'Sample owner 7', businessType: 'Home kitchen', city: 'Islamabad', whatsappNumber: '+923000000007', channelLink: 'https://whatsapp.com/channel/sample7', channelFollowers: 54, createdAt: ago(12), onboardingDone: true, itemCount: 8, photoCount: 5, postCount: 0, sharesOpened: 5, lastPostAt: null, lastShareAt: ago(1), currentStreak: 0 },
];

/**
 * Where the panel gets its rows. Today it returns sample data.
 * When the Firebase project exists, replace `load()` with a Firestore
 * collection-group query on `shops` and keep the rest of the panel unchanged.
 */
@Injectable({ providedIn: 'root' })
export class ShopsSource {
  readonly rows = signal<ShopRow[]>([]);
  readonly isSample = true;

  async load(): Promise<void> {
    this.rows.set(SAMPLE);
  }
}
