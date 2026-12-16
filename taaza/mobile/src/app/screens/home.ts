import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { I18n, LANGS } from '../core/i18n';
import { Store } from '../core/store';
import { Photos } from '../core/photos';
import { Item, UNITS, Unit } from '../core/models';
import { APP_VERSION, DEVELOPER } from '../core/about';
import { LogoComponent } from '../core/logo';
import { BackService } from '../core/back';

const TINTS = ['#F3D9B8', '#EBD3A2', '#F1C9A0', '#E8CFAE', '#F5E3C8', '#EED6B0'];

@Component({
  selector: 'app-home',
  imports: [FormsModule, RouterLink, LogoComponent],
  template: `
    <div class="screen">
      <div class="row between">
        <div class="stack" style="gap: 0; min-width: 0">
          <div class="muted" style="font-size: 13px; font-weight: 500">{{ store.state().shop.name }} · {{ i.dateText(i.lang()) }}</div>
          <h1>{{ i.t('home.title') }}</h1>
        </div>
        <button class="icon-btn" [attr.aria-label]="i.t('home.menu')" (click)="menu.set(true)">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h14M3 10h14M3 14h14" /></svg>
        </button>
      </div>

      @if (!store.state().shop.channelLink) {
        <a class="note" routerLink="/setup" style="text-decoration: none"><b>{{ i.t('home.addChannel') }}</b></a>
      }

      <div class="grid2">
        <button class="btn outline" [disabled]="!store.lastPost()" (click)="store.sameAsYesterday()">{{ i.t('home.same') }}</button>
        <a class="btn ghost" routerLink="/setup">{{ i.t('home.setup') }}</a>
      </div>

      <div class="grid2">
        @for (it of store.items(); track it.id; let n = $index) {
          <div class="box" [class.on]="store.selected().has(it.id)">
            <button class="pick" [attr.aria-pressed]="store.selected().has(it.id)" (click)="store.toggleToday(it.id)">
              <span class="photo" [style.background-color]="tint(n)" [style.background-image]="bg(it)">
                <span class="tag">{{ photoLabel(it) }}</span>
              </span>
              <span class="meta">
                <b>{{ store.itemName(it, i.lang()) }}</b>
                <span>{{ store.selected().has(it.id) ? i.t('home.fresh') : i.t('home.tap') }}</span>
              </span>
            </button>
            @if (store.state().showPrices) {
              <button class="price" (click)="editPrice(it)">{{ store.priceLabel(it, i.lang()) || i.t('price.set') }}</button>
            }
            <button class="cam" [attr.aria-label]="i.t('home.newPhoto')" (click)="askSource(it)">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h3l1.5-2h5L14 7h3v9H3z" /><circle cx="10" cy="11" r="2.8" /></svg>
            </button>
          </div>
        }
        <button class="box add" (click)="adding.set(true)">
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
          <span>{{ i.t('home.addItem') }}</span>
        </button>
      </div>

      <div class="muted center">{{ i.t('home.hint') }}</div>
      <div class="spacer" style="min-height: 8px"></div>
      <a class="btn sticky" [class.off]="count() === 0" [routerLink]="count() ? '/card' : null">{{ i.t('home.make', { n: count() }) }}</a>
    </div>

    @if (sourceFor(); as it) {
      <div class="sheet-backdrop" (click)="sourceFor.set(null)">
        <div class="sheet" (click)="$event.stopPropagation()">
          <b>{{ store.itemName(it, i.lang()) }}</b>
          <button class="btn" (click)="take(it, 'camera')">{{ i.t('photo.camera') }}</button>
          <button class="btn ghost" (click)="take(it, 'gallery')">{{ i.t('photo.gallery') }}</button>
          <button class="btn ghost" (click)="sourceFor.set(null)">{{ i.t('common.cancel') }}</button>
        </div>
      </div>
    }

    @if (pending(); as p) {
      <div class="sheet-backdrop">
        <div class="sheet">
          <div class="muted" style="font-weight: 600">{{ store.itemName(p.item, i.lang()) }}</div>
          <h1>{{ i.t('photo.title') }}</h1>
          <div class="preview" [style.background-image]="'url(' + p.dataUrl + ')'">
            <span class="tag">{{ i.t('photo.new') }}</span>
            @if (photos.src(p.item.photo); as old) {
              <span class="old"><img [src]="old" alt="" /><span>{{ i.t('photo.old') }}</span></span>
            }
          </div>
          <button class="btn ghost" (click)="take(p.item, p.source)">{{ i.t('photo.retake') }}</button>
          <button class="choice primary" (click)="usePhoto(false)"><b>{{ i.t('photo.todayT') }}</b><span>{{ i.t('photo.todayB') }}</span></button>
          <button class="choice" (click)="usePhoto(true)"><b>{{ i.t('photo.keepT') }}</b><span>{{ i.t('photo.keepB') }}</span></button>
          <button class="link" (click)="pending.set(null)">{{ i.t('photo.cancel') }}</button>
        </div>
      </div>
    }

    @if (priceFor(); as it) {
      <div class="sheet-backdrop" (click)="priceFor.set(null)">
        <div class="sheet" (click)="$event.stopPropagation()">
          <div class="muted" style="font-weight: 600">{{ store.itemName(it, i.lang()) }}</div>
          <div class="field">
            <label class="label" for="pamount">{{ i.t('price.amount') }}</label>
            <input id="pamount" type="number" inputmode="decimal" min="0" dir="ltr" [(ngModel)]="priceValue" />
          </div>
          <div class="label">{{ i.t('price.per') }}</div>
          <div class="chips">
            @for (u of units; track u) {
              <button class="chip" [class.on]="priceUnit() === u" [attr.aria-pressed]="priceUnit() === u" (click)="priceUnit.set(u)">{{ i.t('unit.' + u) }}</button>
            }
          </div>
          <button class="btn" [disabled]="!validPrice()" (click)="savePrice()">{{ i.t('common.save') }}</button>
          <button class="btn ghost" (click)="clearPrice()">{{ i.t('price.none') }}</button>
        </div>
      </div>
    }

    @if (about()) {
      <div class="sheet-backdrop" (click)="about.set(false)">
        <div class="sheet" (click)="$event.stopPropagation()">
          <app-logo [height]="34" />
          <div class="muted">{{ i.t('about.version') }} <span dir="ltr">{{ version }}</span></div>
          <div class="panel stack" style="gap: 4px">
            <div class="label">{{ i.t('about.developer') }}</div>
            <b lang="en">{{ dev.name }}</b>
            <a class="contact" [href]="'mailto:' + dev.email" dir="ltr" lang="en">{{ dev.email }}</a>
            <a class="contact" [href]="'tel:' + dev.phone" dir="ltr" lang="en">{{ dev.phoneDisplay }}</a>
          </div>
          <button class="btn" (click)="about.set(false)">{{ i.t('common.done') }}</button>
        </div>
      </div>
    }

    @if (adding()) {
      <div class="sheet-backdrop" (click)="adding.set(false)">
        <div class="sheet" (click)="$event.stopPropagation()">
          <div class="field">
            <label class="label" for="newitem">{{ i.t('home.addItem') }}</label>
            <input id="newitem" type="text" [(ngModel)]="newName" [placeholder]="i.t('items.placeholder')" (keyup.enter)="addItem()" />
          </div>
          <button class="btn" [disabled]="!newName().trim()" (click)="addItem()">{{ i.t('common.add') }}</button>
          <button class="btn ghost" (click)="adding.set(false)">{{ i.t('common.cancel') }}</button>
        </div>
      </div>
    }

    @if (menu()) {
      <div class="sheet-backdrop" (click)="menu.set(false)">
        <div class="sheet" (click)="$event.stopPropagation()">
          <div class="label">{{ i.t('menu.language') }}</div>
          <div class="grid2">
            @for (l of langs; track l.id) {
              <button class="chip" [class.on]="i.lang() === l.id" [attr.lang]="l.id" (click)="store.setAppLang(l.id)">{{ l.label }}</button>
            }
          </div>
          <div class="label">{{ i.t('menu.prices') }}</div>
          <div class="grid2">
            <button class="chip" [class.on]="store.state().showPrices" (click)="store.setShowPrices(true)">{{ i.t('common.yes') }}</button>
            <button class="chip" [class.on]="!store.state().showPrices" (click)="store.setShowPrices(false)">{{ i.t('common.no') }}</button>
          </div>
          <a class="btn ghost" routerLink="/setup">{{ i.t('home.setup') }}</a>
          <a class="btn ghost" routerLink="/reminder">{{ i.t('menu.reminder') }}</a>
          <a class="btn ghost" routerLink="/shop">{{ i.t('menu.shop') }}</a>
          <a class="btn ghost" routerLink="/guide">{{ i.t('guide.title') }}</a>
          <button class="btn ghost" (click)="menu.set(false); about.set(true)">{{ i.t('menu.about') }}</button>
          <button class="btn" (click)="menu.set(false)">{{ i.t('common.done') }}</button>
        </div>
      </div>
    }
  `,
  styles: `
    .box { position: relative; border-radius: 14px; overflow: hidden; background: var(--surface); border: 2px solid var(--line); }
    .box.on { background: var(--accent-tint); border-color: var(--accent); }
    .pick { width: 100%; padding: 0; border: 0; background: transparent; text-align: start; display: flex; flex-direction: column; }
    .photo { height: 86px; display: flex; align-items: flex-end; padding: 8px; background-size: cover; background-position: center; }
    .tag { font-size: 12px; font-weight: 600; color: #3b2a1e; background: #fff; border-radius: 6px; padding: 1px 6px; }
    .meta { padding: 8px 10px 10px; display: flex; flex-direction: column; gap: 1px; }
    .meta b { font-size: 15px; }
    .meta span { font-size: 13px; font-weight: 500; color: var(--muted); }
    .box.on .meta span { color: var(--accent-ink); }
    .price { width: 100%; min-height: 44px; padding: 0 10px; border: 0; border-top: 1.5px solid var(--line); background: transparent; text-align: start; font-size: 14px; font-weight: 600; color: var(--accent-ink); }
    .box.on .price { border-top-color: #e9c3a6; }
    .contact { display: block; padding: 10px 0; color: var(--accent-ink); font-weight: 600; }
    .cam { position: absolute; top: 6px; inset-inline-end: 6px; width: 44px; height: 44px; border-radius: 22px; border: 0; background: #fff; display: flex; align-items: center; justify-content: center; }
    .box.add { min-height: 140px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; border-style: dashed; color: var(--accent-ink); font-weight: 600; font-size: 14px; }
    .sticky { position: sticky; bottom: calc(12px + env(safe-area-inset-bottom)); }
    .btn.off { background: #cfc9c2; color: #5f5650; pointer-events: none; }
    .preview { position: relative; height: 260px; border-radius: 16px; background: #f1c9a0 center / cover; display: flex; align-items: flex-end; padding: 12px; }
    .old { position: absolute; top: 12px; inset-inline-end: 12px; background: #fff; border-radius: 12px; padding: 6px; display: flex; flex-direction: column; align-items: center; font-size: 12px; font-weight: 600; }
    .old img { width: 64px; height: 64px; border-radius: 8px; object-fit: cover; }
    .choice { border: 2px solid var(--accent); border-radius: 14px; background: var(--surface); padding: 12px 16px; text-align: start; display: flex; flex-direction: column; gap: 2px; }
    .choice b { font-size: 17px; color: var(--accent-ink); }
    .choice span { font-size: 14px; color: var(--ink-2); }
    .choice.primary { background: var(--accent); }
    .choice.primary b, .choice.primary span { color: #fff; }
    .link { min-height: 44px; border: 0; background: transparent; color: var(--accent); font-weight: 600; text-decoration: underline; }
  `,
})
export class HomeScreen implements OnDestroy {
  private readonly back = inject(BackService);
  readonly i = inject(I18n);
  readonly store = inject(Store);
  readonly photos = inject(Photos);
  readonly langs = LANGS;

  readonly count = computed(() => this.store.selected().size);
  readonly menu = signal(false);
  readonly adding = signal(false);
  readonly newName = signal('');
  readonly sourceFor = signal<Item | null>(null);
  readonly units = UNITS;
  readonly dev = DEVELOPER;
  readonly version = APP_VERSION;
  readonly about = signal(false);
  readonly priceFor = signal<Item | null>(null);
  readonly priceValue = signal<number | null>(null);
  readonly priceUnit = signal<Unit>('piece');
  readonly validPrice = computed(() => {
    const v = Number(this.priceValue());
    return Number.isFinite(v) && v > 0;
  });
  readonly pending = signal<{ item: Item; dataUrl: string; source: 'camera' | 'gallery' } | null>(null);

  constructor() {
    // Android back closes whichever sheet is open before it does anything else.
    this.back.setOverlayCloser(() => {
      for (const sheet of [this.pending, this.sourceFor, this.priceFor] as { (): unknown; set(v: null): void }[]) {
        if (sheet()) {
          sheet.set(null);
          return true;
        }
      }
      for (const flag of [this.about, this.adding, this.menu]) {
        if (flag()) {
          flag.set(false);
          return true;
        }
      }
      return false;
    });
  }

  ngOnDestroy(): void {
    this.back.setOverlayCloser(null);
  }

  tint(n: number): string {
    return TINTS[n % TINTS.length];
  }

  bg(item: Item): string | null {
    const src = this.photos.src(this.store.photoOf(item));
    return src ? `url("${src}")` : null;
  }

  photoLabel(item: Item): string {
    if (this.store.hasTodayPhoto(item)) return this.i.t('home.today');
    return item.photo ? this.i.t('home.saved') : this.i.t('home.nophoto');
  }

  askSource(item: Item): void {
    this.sourceFor.set(item);
  }

  async take(item: Item, source: 'camera' | 'gallery'): Promise<void> {
    this.sourceFor.set(null);
    const dataUrl = await this.photos.pick(source);
    if (!dataUrl) return;
    if (!item.photo) {
      // First photo for this item: nothing to choose between, just save it.
      this.store.setPhoto(item.id, await this.photos.save(dataUrl), true);
      return;
    }
    this.pending.set({ item, dataUrl, source });
  }

  async usePhoto(keep: boolean): Promise<void> {
    const p = this.pending();
    if (!p) return;
    this.pending.set(null);
    this.store.setPhoto(p.item.id, await this.photos.save(p.dataUrl), keep);
  }

  editPrice(item: Item): void {
    this.priceValue.set(item.price ?? null);
    this.priceUnit.set(item.unit ?? 'piece');
    this.priceFor.set(item);
  }

  savePrice(): void {
    const item = this.priceFor();
    if (!item || !this.validPrice()) return;
    this.store.setPrice(item.id, Number(this.priceValue()), this.priceUnit());
    this.priceFor.set(null);
  }

  clearPrice(): void {
    const item = this.priceFor();
    if (item) this.store.setPrice(item.id, null, this.priceUnit());
    this.priceFor.set(null);
  }

  addItem(): void {
    this.store.addItem(this.newName());
    this.newName.set('');
    this.adding.set(false);
  }
}
