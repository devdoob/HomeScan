import { Injectable, computed, inject, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { AppState, Item, Lang, SCHEMA_VERSION, Unit, emptyState, newId, todayKey } from './models';
import { I18n } from './i18n';
import { businessType } from './seed';

const KEY = 'taaza.state';

/** Single source of truth. Everything lives in one JSON document on the phone. */
@Injectable({ providedIn: 'root' })
export class Store {
  private readonly i18n = inject(I18n);
  private readonly _state = signal<AppState>(emptyState());

  readonly state = this._state.asReadonly();
  readonly items = computed(() => [...this._state().items].sort((a, b) => b.timesPosted - a.timesPosted));
  readonly selected = computed(() => new Set(this._state().selectedToday));
  readonly lastPost = computed(() => {
    const posts = this._state().posts;
    return posts.length ? posts[posts.length - 1] : null;
  });

  async load(): Promise<void> {
    const { value } = await Preferences.get({ key: KEY });
    let s = emptyState();
    if (value) {
      try {
        s = this.migrate(JSON.parse(value));
      } catch {
        s = emptyState();
      }
    } else {
      s.appLang = s.cardLang = s.captionLang = navigator.language?.startsWith('ur') ? 'ur' : 'en';
    }
    // A new day clears yesterday's selection and any "today only" photos.
    const today = todayKey();
    if (s.selectedDate !== today) {
      s.selectedToday = [];
      s.selectedDate = today;
    }
    for (const id of Object.keys(s.overrides)) if (s.overrides[id].date !== today) delete s.overrides[id];
    this._state.set(s);
    this.i18n.setLang(s.appLang);
    await this.persist();
  }

  private migrate(raw: Partial<AppState>): AppState {
    if ((raw.schemaVersion ?? 0) > SCHEMA_VERSION) throw new Error('Stored data is from a newer app version');
    // Version 1 is the first shape; later versions add their steps here.
    const base = emptyState();
    return { ...base, ...raw, shop: { ...base.shop, ...(raw.shop ?? {}) }, schemaVersion: SCHEMA_VERSION } as AppState;
  }

  private async persist(): Promise<void> {
    await Preferences.set({ key: KEY, value: JSON.stringify(this._state()) });
  }

  update(patch: (s: AppState) => void): void {
    const next: AppState = structuredClone(this._state());
    patch(next);
    this._state.set(next);
    void this.persist();
  }

  log(type: string, detail?: string): void {
    this.update((s) => {
      s.events.push({ type, at: new Date().toISOString(), detail });
      if (s.events.length > 500) s.events.splice(0, s.events.length - 500);
    });
  }

  setAppLang(lang: Lang): void {
    const first = !this._state().onboarded;
    this.update((s) => {
      s.appLang = lang;
      if (first) s.cardLang = s.captionLang = lang;
    });
    this.i18n.setLang(lang);
  }

  setBusinessType(id: string): void {
    this.update((s) => (s.shop.businessType = id));
    this.log('onboarding_step', 'business_type:' + id);
  }

  /** Replace the item list during onboarding with the chosen seed and custom names. */
  setOnboardingItems(names: { name: string; names?: Item['names'] }[]): void {
    this.update((s) => {
      s.items = names.map((n) => ({ id: newId(), name: n.name, names: n.names, timesPosted: 0 }));
    });
    this.log('onboarding_step', 'items:' + names.length);
  }

  addItem(name: string): void {
    const clean = name.trim();
    if (!clean) return;
    this.update((s) => s.items.push({ id: newId(), name: clean, timesPosted: 0 }));
    this.log('item_added');
  }

  setShowPrices(show: boolean): void {
    this.update((s) => (s.showPrices = show));
    this.log('prices_setting', show ? 'on' : 'off');
  }

  setPrice(itemId: string, price: number | null, unit: Unit): void {
    this.update((s) => {
      const item = s.items.find((i) => i.id === itemId);
      if (!item) return;
      item.price = price;
      item.unit = unit;
    });
    this.log('price_set');
  }

  /** Price text for an item in a language, or '' when prices are off or this item has none. */
  priceLabel(item: Item, lang: Lang): string {
    if (!this._state().showPrices || item.price == null || item.price <= 0) return '';
    return this.i18n.priceText(lang, item.price, item.unit ?? 'piece');
  }

  /** Price split into amount and unit for the card image, or null when there is nothing to show. */
  priceParts(item: Item, lang: Lang): { amount: string; per: string } | null {
    if (!this._state().showPrices || item.price == null || item.price <= 0) return null;
    return this.i18n.priceParts(lang, item.price, item.unit ?? 'piece');
  }

  finishOnboarding(): void {
    this.update((s) => (s.onboarded = true));
    this.log('onboarding_done');
  }

  toggleToday(id: string): void {
    this.update((s) => {
      const i = s.selectedToday.indexOf(id);
      if (i >= 0) s.selectedToday.splice(i, 1);
      else s.selectedToday.push(id);
      s.selectedDate = todayKey();
    });
  }

  sameAsYesterday(): void {
    const last = this.lastPost();
    if (!last) return;
    this.update((s) => {
      const existing = new Set(s.items.map((i) => i.id));
      s.selectedToday = last.itemIds.filter((id) => existing.has(id));
      s.selectedDate = todayKey();
    });
  }

  itemName(item: Item, lang: Lang): string {
    return item.names?.[lang] ?? item.name;
  }

  /** The photo to show for an item right now: today's override, else the saved photo. */
  photoOf(item: Item): string | undefined {
    const o = this._state().overrides[item.id];
    return o && o.date === todayKey() ? o.photo : item.photo;
  }

  hasTodayPhoto(item: Item): boolean {
    const o = this._state().overrides[item.id];
    return !!o && o.date === todayKey();
  }

  setPhoto(itemId: string, photo: string, keep: boolean): void {
    this.update((s) => {
      const item = s.items.find((i) => i.id === itemId);
      if (!item) return;
      if (keep || !item.photo) {
        item.photo = photo;
        delete s.overrides[itemId];
      } else {
        s.overrides[itemId] = { photo, date: todayKey() };
      }
      if (!s.selectedToday.includes(itemId)) s.selectedToday.push(itemId);
      s.selectedDate = todayKey();
    });
    this.log('photo_added', keep ? 'saved' : 'today_only');
  }

  headline(lang: Lang): string {
    return businessType(this._state().shop.businessType).headline[lang];
  }

  /** Called when the share sheet opens. Confirmation comes later from the owner. */
  recordShare(): string {
    const id = newId();
    this.update((s) => {
      s.posts.push({ id, date: todayKey(), itemIds: [...s.selectedToday], sharedAt: new Date().toISOString(), confirmed: false });
      if (s.posts.length > 400) s.posts.splice(0, s.posts.length - 400);
    });
    this.log('share_opened');
    return id;
  }

  confirmPost(postId: string): void {
    this.update((s) => {
      const post = s.posts.find((p) => p.id === postId);
      if (!post || post.confirmed) return;
      post.confirmed = true;
      for (const item of s.items) if (post.itemIds.includes(item.id)) item.timesPosted++;
    });
    this.log('post_confirmed');
  }

  /** Days in a row, ending today or yesterday, with a confirmed post. */
  streak(): number {
    const days = new Set(this._state().posts.filter((p) => p.confirmed).map((p) => p.date));
    const d = new Date();
    if (!days.has(todayKey(d))) d.setDate(d.getDate() - 1);
    let n = 0;
    while (days.has(todayKey(d))) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }
}
