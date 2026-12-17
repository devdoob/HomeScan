import { Injectable, effect, inject } from '@angular/core';
import { APP_VERSION } from './about';
import { Activation } from './activation';
import { todayKey } from './models';
import { businessType } from './seed';
import { Store } from './store';

const LAST_KEY = 'taaza.sync.last';

/**
 * Sends a small summary of this shop to Firestore (`shops/{uid}`) for the admin panel:
 * who it is, the channel link and how much the app is used. No photos and no item names.
 * It runs a few seconds after a change, only when the summary really changed, and
 * fails silently when offline; the next change or app start tries again.
 */
@Injectable({ providedIn: 'root' })
export class Sync {
  private readonly store = inject(Store);
  private readonly activation = inject(Activation);
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (!this.activation.configured) return;
    effect(() => {
      this.store.state();
      if (!this.activation.active()) return;
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.push(), 4000);
    });
  }

  private summary() {
    const s = this.store.state();
    const { code, at } = this.activation.info();
    const confirmed = s.posts.filter((p) => p.confirmed);
    const last = <T extends { sharedAt: string }>(list: T[]) => (list.length ? list[list.length - 1].sharedAt : null);
    return {
      code,
      activatedAt: at,
      name: s.shop.name,
      businessType: businessType(s.shop.businessType).name.en,
      area: s.shop.area,
      phone: s.shop.phone,
      hours: s.shop.hours,
      channelLink: s.shop.channelLink,
      onboardingDone: s.onboarded,
      appLang: s.appLang,
      appVersion: APP_VERSION,
      device: navigator.userAgent.slice(0, 200),
      showPrices: s.showPrices,
      showPhotos: s.showPhotos,
      itemCount: s.items.length,
      photoCount: s.items.filter((i) => !!i.photo).length,
      postCount: confirmed.length,
      sharesOpened: s.posts.length,
      lastPostAt: last(confirmed),
      lastShareAt: last(s.posts),
      currentStreak: this.store.streak(),
      lastOpenDay: todayKey(),
    };
  }

  private async push(): Promise<void> {
    const summary = this.summary();
    if (!summary.code) return;
    const json = JSON.stringify(summary);
    if (localStorage.getItem(LAST_KEY) === json) return;
    try {
      const { fs, db, uid } = await this.activation.session();
      await fs.setDoc(fs.doc(db, 'shops', uid), { ...summary, updatedAt: fs.serverTimestamp() }, { merge: true });
      localStorage.setItem(LAST_KEY, json);
    } catch (e) {
      console.warn('sync skipped', e);
    }
  }
}
