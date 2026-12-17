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

      <div class="row" style="gap: 8px">
        <button class="pill" [disabled]="!store.lastPost()" (click)="store.sameAsYesterday()">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10a6 6 0 1 1 2 4.5M4 15v-4h4" /></svg>
          <span>{{ i.t('home.same') }}</span>
        </button>
        <a class="pill" routerLink="/setup">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h2v2h-2zM16 16h1v1h-1zM16 12h1M12 16h1" /></svg>
          <span>{{ i.t('home.setup') }}</span>
        </a>
      </div>

      @if (!store.state().showPhotos) {
        <div class="rows">
          @for (it of store.items(); track it.id) {
            <div class="line" [class.on]="store.selected().has(it.id)">
              <button class="lpick" [attr.aria-pressed]="store.selected().has(it.id)" (click)="store.toggleToday(it.id)">
                <span class="check" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 7.5l3 3 6-7" /></svg>
                </span>
                <span class="meta">
                  <b>{{ store.itemName(it, i.lang()) }}</b>
                  <span>{{ store.selected().has(it.id) ? i.t('home.fresh') : i.t('home.tap') }}</span>
                </span>
              </button>
              @if (store.state().showPrices) {
                <button class="price" (click)="editPrice(it)"><span [class.empty]="!store.priceLabel(it, i.lang())">{{ store.priceLabel(it, i.lang()) || i.t('price.set') }}</span></button>
              }
            </div>
          }
          <button class="line addline" (click)="adding.set(true)">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
            <span>{{ i.t('home.addItem') }}</span>
          </button>
        </div>
      } @else {
      <div class="grid2">
        @for (it of store.items(); track it.id; let n = $index) {
          <div class="box" [class.on]="store.selected().has(it.id)">
            <button class="pick" [attr.aria-pressed]="store.selected().has(it.id)" (click)="store.toggleToday(it.id)">
              <span class="photo" [style.background-color]="tint(n)" [style.background-image]="bg(it)">
                <span class="check" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 7.5l3 3 6-7" /></svg>
                </span>
                @if (store.hasTodayPhoto(it)) { <span class="tag">{{ i.t('home.today') }}</span> }
              </span>
              <span class="meta">
                <b>{{ store.itemName(it, i.lang()) }}</b>
                <span>{{ store.selected().has(it.id) ? i.t('home.fresh') : i.t('home.tap') }}</span>
              </span>
            </button>
            @if (store.state().showPrices) {
              <button class="price" (click)="editPrice(it)"><span [class.empty]="!store.priceLabel(it, i.lang())">{{ store.priceLabel(it, i.lang()) || i.t('price.set') }}</span></button>
            }
            <button class="cam" [attr.aria-label]="i.t('home.newPhoto')" (click)="askSource(it)">
              <span><svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h3l1.5-2h5L14 7h3v9H3z" /><circle cx="10" cy="11" r="2.8" /></svg></span>
            </button>
          </div>
        }
        <button class="box add" (click)="adding.set(true)">
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
          <span>{{ i.t('home.addItem') }}</span>
        </button>
      </div>
      }

      <div class="muted center">{{ store.state().showPhotos ? i.t('home.hint') : i.t('home.hintList') }}</div>
      <div class="spacer" style="min-height: 8px"></div>
      <div class="cta">
        <a class="btn" [class.off]="count() === 0" [routerLink]="count() ? '/card' : null">{{ i.t('home.make', { n: count() }) }}</a>
      </div>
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
          <!-- Developer details read left to right in every app language. -->
          <div class="panel stack" style="gap: 4px" dir="ltr" lang="en">
            <div class="label">Developer</div>
            <b>{{ dev.name }}</b>
            <div class="row between">
              <a class="contact" [href]="'mailto:' + dev.email">{{ dev.email }}</a>
              <button class="copy" [attr.aria-label]="i.t('about.copyEmail')" (click)="copy(dev.email)">
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="10" height="10" rx="2" /><path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" /></svg>
              </button>
            </div>
            <div class="row between">
              <a class="contact" [href]="'tel:' + dev.phone">{{ dev.phoneDisplay }}</a>
              <button class="copy" [attr.aria-label]="i.t('about.copyPhone')" (click)="copy(dev.phone)">
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="10" height="10" rx="2" /><path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" /></svg>
              </button>
            </div>
          </div>
          @if (copied()) { <div class="muted center" role="status" style="color: var(--green-ink); font-weight: 600">{{ i.t('about.copied') }}</div> }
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
          <a class="btn ghost" routerLink="/setup">{{ i.t('home.setup') }}</a>
          <a class="btn ghost" routerLink="/reminder">{{ i.t('menu.reminder') }}</a>
          <a class="btn ghost" routerLink="/settings">{{ i.t('settings.title') }}</a>
          <a class="btn ghost" routerLink="/guide">{{ i.t('guide.title') }}</a>
          <button class="btn ghost" (click)="menu.set(false); about.set(true)">{{ i.t('menu.about') }}</button>
          <button class="btn" (click)="menu.set(false)">{{ i.t('common.done') }}</button>
        </div>
      </div>
    }
  `,
  styles: `
    .pill { flex: 1; min-height: 46px; padding: 0 14px; border: 0; border-radius: 23px; background: var(--surface); box-shadow: var(--shadow); color: var(--ink); font-size: 14px; font-weight: 550; display: flex; align-items: center; justify-content: center; gap: 8px; text-decoration: none; }
    .pill:disabled { color: #9b938b; box-shadow: none; background: var(--sunk); }
    .box { position: relative; border-radius: 18px; overflow: hidden; background: var(--surface); box-shadow: var(--shadow); outline: 2px solid transparent; outline-offset: -2px; transition: outline-color 0.15s ease; }
    .box.on { outline-color: var(--green); }
    .pick { width: 100%; padding: 0; border: 0; background: transparent; text-align: start; display: flex; flex-direction: column; }
    .photo { position: relative; height: 104px; display: flex; align-items: flex-end; padding: 8px; background-size: cover; background-position: center; }
    .check { position: absolute; top: 10px; inset-inline-start: 10px; width: 26px; height: 26px; border-radius: 13px; background: rgba(255, 255, 255, 0.92); color: transparent; border: 1.5px solid rgba(38, 34, 30, 0.25); display: flex; align-items: center; justify-content: center; }
    .box.on .check { background: var(--green); border-color: var(--green); color: #fff; }
    .tag { font-size: 12px; font-weight: 600; color: var(--ink); background: rgba(255, 255, 255, 0.92); border-radius: 8px; padding: 1px 8px; }
    .meta { padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 1px; }
    .meta b { font-size: 15px; font-weight: 600; }
    .meta span { font-size: 13px; color: var(--muted); }
    .box.on .meta span { color: var(--green-ink); font-weight: 550; }
    .price { width: 100%; min-height: 44px; padding: 0 12px 10px; border: 0; background: transparent; text-align: start; display: flex; align-items: center; }
    .price span { font-size: 13px; font-weight: 600; color: var(--ink); background: var(--sunk); border-radius: 10px; padding: 5px 10px; }
    .price span.empty { color: var(--muted); font-weight: 550; }
    .rows { display: flex; flex-direction: column; gap: 8px; }
    .line { position: relative; display: flex; align-items: center; border-radius: 16px; background: var(--surface); box-shadow: var(--shadow); outline: 2px solid transparent; outline-offset: -2px; }
    .line.on { outline-color: var(--green); }
    .lpick { flex: 1; min-width: 0; min-height: 60px; padding: 8px 14px; border: 0; background: transparent; text-align: start; display: flex; align-items: center; gap: 12px; }
    .line .check { position: static; flex: none; background: #fff; }
    .line.on .check { background: var(--green); border-color: var(--green); color: #fff; }
    .line .meta { padding: 0; }
    .line .price { width: auto; flex: none; padding: 0 12px; }
    .addline { min-height: 56px; justify-content: center; gap: 8px; border: 1.5px dashed var(--line-strong); background: transparent; box-shadow: none; color: var(--muted); font-weight: 550; font-size: 14px; }
    .contact { display: block; padding: 10px 0; color: var(--accent-ink); font-weight: 600; text-decoration: none; min-width: 0; overflow-wrap: anywhere; }
    .copy { width: 44px; height: 44px; flex: none; border-radius: 12px; border: 0; background: var(--sunk); color: var(--ink); display: flex; align-items: center; justify-content: center; }
    .cam { position: absolute; top: 2px; inset-inline-end: 2px; width: 44px; height: 44px; border: 0; background: transparent; display: flex; align-items: center; justify-content: center; }
    .cam span { width: 34px; height: 34px; border-radius: 17px; background: rgba(255, 255, 255, 0.92); color: var(--ink); display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 3px rgba(38, 34, 30, 0.15); }
    .box.add { min-height: 150px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; border: 1.5px dashed var(--line-strong); background: transparent; box-shadow: none; color: var(--muted); font-weight: 550; font-size: 14px; }
    /* The bar fades the list out behind the button instead of letting tiles show through it. */
    .cta { position: sticky; bottom: 0; margin: 0 -20px calc(-20px - env(safe-area-inset-bottom)); padding: 18px 20px calc(16px + env(safe-area-inset-bottom)); background: linear-gradient(to bottom, rgba(245, 243, 239, 0), var(--bg) 34%); }
    .btn.off { background: #dcd6ce; color: #6f665e; pointer-events: none; box-shadow: none; }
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
  readonly copied = signal(false);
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

  async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    } catch {
      /* clipboard not available */
    }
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
