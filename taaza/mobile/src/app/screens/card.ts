import { Component, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { I18n, LANGS } from '../core/i18n';
import { Store } from '../core/store';
import { Photos } from '../core/photos';
import { CardInput, CardRenderer } from '../core/card';
import { Sharer } from '../core/share';
import { CARD_COLORS, Lang, todayKey } from '../core/models';
import { BackService } from '../core/back';

@Component({
  selector: 'app-card',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="screen">
      <div class="row">
        <a class="icon-btn" routerLink="/home" [attr.aria-label]="i.t('common.back')">
          <svg class="flip" aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4l-6 6 6 6" /></svg>
        </a>
        <h1 style="font-size: 22px">{{ i.t('card.title') }}</h1>
      </div>

      <div class="frame" [class.dim]="!st().postCard">
        @if (preview(); as src) { <img [src]="src" alt="" /> }
      </div>

      <div class="row" style="gap: 8px" [class.dim]="!st().postCard">
        <span class="label side">{{ i.t('card.colour') }}</span>
        @for (c of colors; track c) {
          <button class="swatch" [class.on]="store.state().cardColor === c" [attr.aria-label]="c" [attr.aria-pressed]="store.state().cardColor === c" (click)="setColor(c)"><i [style.background]="c"></i></button>
        }
      </div>
      <div class="row" style="gap: 8px">
        <label class="opt side">
          <input type="checkbox" class="tick" [checked]="st().postCard" [attr.aria-label]="i.t('card.includeCard')" (change)="toggle('card')" />
          <span>{{ i.t('card.cardLang') }}</span>
        </label>
        @for (l of langs; track l.id) {
          <button class="chip grow" [class.on]="st().cardLang === l.id" [disabled]="!st().postCard" [attr.lang]="l.id" (click)="setCardLang(l.id)">{{ l.label }}</button>
        }
      </div>
      <div class="row" style="gap: 8px">
        <label class="opt side">
          <input type="checkbox" class="tick" [checked]="st().postCaption" [attr.aria-label]="i.t('card.includeCaption')" (change)="toggle('caption')" />
          <span>{{ i.t('card.captionLang') }}</span>
        </label>
        @for (l of langs; track l.id) {
          <button class="chip grow" [class.on]="st().captionLang === l.id" [disabled]="!st().postCaption" [attr.lang]="l.id" (click)="setCaptionLang(l.id)">{{ l.label }}</button>
        }
      </div>

      <div class="field" [class.dim]="!st().postCaption">
        <label class="label" for="cap">{{ i.t('card.caption') }}</label>
        <textarea id="cap" rows="7" [disabled]="!st().postCaption" [attr.dir]="store.state().captionLang === 'ur' ? 'rtl' : 'ltr'" [attr.lang]="store.state().captionLang" [(ngModel)]="caption"></textarea>
      </div>

      <div class="spacer"></div>
      <button class="btn green" [disabled]="busy()" (click)="post('square')">{{ i.t('card.post') }}</button>
      <div class="grid2">
        <button class="btn ghost" [disabled]="busy() || !st().postCard" (click)="post('status')">{{ i.t('card.status') }}</button>
        <button class="btn ghost" [disabled]="busy() || !st().postCard" (click)="save()">{{ i.t('card.save') }}</button>
      </div>
    </div>

    @if (asking()) {
      <div class="sheet-backdrop">
        <div class="sheet">
          <h1>{{ i.t('card.asked') }}</h1>
          <button class="btn green" (click)="answer(true)">{{ i.t('card.posted') }}</button>
          <button class="btn ghost" (click)="answer(false)">{{ i.t('card.notyet') }}</button>
        </div>
      </div>
    }
    @if (toast()) { <div class="toast" role="status">{{ toast() }}</div> }
  `,
  styles: `
    .frame { border-radius: 18px; overflow: hidden; background: #fff; aspect-ratio: 1; box-shadow: var(--shadow); }
    .frame img { display: block; width: 100%; height: 100%; }
    .side { width: 104px; flex: none; }
    .opt { display: flex; align-items: center; gap: 8px; min-height: 44px; color: var(--ink); font-size: 14px; font-weight: 550; }
    .tick { appearance: none; width: 24px; height: 24px; flex: none; margin: 0; border-radius: 8px; border: 1.5px solid var(--line-strong); background: #fff center / 16px no-repeat; }
    .tick:checked { border-color: var(--green); background-color: var(--green); background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 14' fill='none' stroke='white' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M2.5 7.5l3 3 6-7'/%3E%3C/svg%3E"); }
    .dim { opacity: 0.45; }
    .chip:disabled { opacity: 0.45; }
    .grow { flex: 1; }
    .swatch { flex: 1; height: 44px; padding: 4px; border-radius: 14px; background: transparent; border: 2px solid transparent; }
    .swatch.on { border-color: var(--ink); background: #fff; }
    .swatch i { display: block; height: 100%; border-radius: 9px; }
    textarea { width: 100%; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--line-strong); background: #fff; font: inherit; resize: none; }
  `,
})
export class CardScreen implements OnDestroy {
  private readonly back = inject(BackService);
  readonly i = inject(I18n);
  readonly store = inject(Store);
  private readonly photos = inject(Photos);
  private readonly renderer = inject(CardRenderer);
  private readonly sharer = inject(Sharer);
  private readonly router = inject(Router);

  readonly st = this.store.state;
  readonly colors = CARD_COLORS;
  readonly langs = LANGS;
  readonly preview = signal<string | null>(null);
  readonly busy = signal(false);
  readonly asking = signal<string | null>(null);
  readonly toast = signal('');
  readonly caption = signal('');

  private readonly chosen = computed(() => {
    const sel = this.store.selected();
    return this.store.items().filter((it) => sel.has(it.id));
  });

  private readonly input = computed<CardInput>(() => {
    const s = this.store.state();
    const lang = s.cardLang;
    return {
      shopName: s.shop.name,
      area: s.shop.area,
      headline: this.store.headline(lang),
      dateText: this.i.dateText(lang),
      items: this.chosen().map((it) => ({
        name: this.store.itemName(it, lang),
        photoSrc: this.photos.src(this.store.photoOf(it)),
        price: this.store.priceParts(it, lang) ?? undefined,
      })),
      color: s.cardColor,
      lang,
      photos: s.showPhotos,
    };
  });

  constructor() {
    if (this.chosen().length === 0) void this.router.navigateByUrl('/home');
    this.caption.set(this.buildCaption());
    // Back while the "Did you post it?" question is open counts as "Not yet".
    this.back.setOverlayCloser(() => {
      if (!this.asking()) return false;
      this.asking.set(null);
      return true;
    });
    let run = 0;
    effect(() => {
      const input = this.input();
      const mine = ++run;
      void this.renderer.square(input).then((canvas) => {
        if (mine === run) this.preview.set(canvas.toDataURL('image/jpeg', 0.9));
      });
    });
  }

  ngOnDestroy(): void {
    this.back.setOverlayCloser(null);
  }

  private buildCaption(): string {
    const s = this.store.state();
    const lang = s.captionLang;
    // Heading with the date on one line, a blank line, one item per line, then where and when.
    // The long first line matters: WhatsApp sizes the caption block to its widest line, and a
    // narrow block sits on the left of the bubble, which leaves right-aligned Urdu in the middle.
    const head = this.i.tIn(lang, 'caption.fresh', { shop: s.shop.name }) + ' · ' + this.i.dateText(lang);
    const lines = this.chosen().map((it) => {
      const price = this.store.priceLabel(it, lang);
      return '• ' + this.store.itemName(it, lang) + (price ? ' — ' + price : '');
    });
    const where: string[] = [];
    if (s.shop.area) where.push(s.shop.area);
    if (s.shop.openHour !== null && s.shop.closeHour !== null) {
      where.push(this.i.tIn(lang, 'caption.hours', { from: this.i.hourLabel(lang, s.shop.openHour), to: this.i.hourLabel(lang, s.shop.closeHour) }));
    }
    const tail = where.length ? ['', where.join(' · ')] : [];
    // WhatsApp picks each line's direction from its first strong letter, so an English item name in an
    // Urdu caption would jump to the left. An invisible direction mark at the start of every line keeps
    // the whole caption on one side: right for Urdu, left for English.
    const mark = lang === 'ur' ? '\u200F' : '\u200E';
    return [head, '', ...lines, ...tail].map((line) => (line ? mark + line : line)).join('\n');
  }

  /** Turns the card or the caption on or off. Turning the last one off turns the other on. */
  toggle(part: 'card' | 'caption'): void {
    this.store.update((s) => {
      if (part === 'card') s.postCard = !s.postCard;
      else s.postCaption = !s.postCaption;
      if (!s.postCard && !s.postCaption) {
        if (part === 'card') s.postCaption = true;
        else s.postCard = true;
      }
    });
  }

  setColor(c: string): void {
    this.store.update((s) => (s.cardColor = c));
  }

  setCardLang(l: Lang): void {
    this.store.update((s) => (s.cardLang = l));
  }

  setCaptionLang(l: Lang): void {
    this.store.update((s) => (s.captionLang = l));
    this.caption.set(this.buildCaption());
  }

  async post(kind: 'square' | 'status'): Promise<void> {
    this.busy.set(true);
    try {
      const s = this.store.state();
      const text = s.postCaption ? this.caption() : '';
      if (text) await this.sharer.copy(text);
      const postId = this.store.recordShare();
      let opened: boolean;
      if (s.postCard || kind === 'status') {
        const canvas = kind === 'square' ? await this.renderer.square(this.input()) : await this.renderer.status(this.input());
        opened = await this.sharer.image(canvas, text, `taaza-${todayKey()}-${kind}.png`);
      } else {
        opened = await this.sharer.text(text);
      }
      if (opened) this.asking.set(postId);
    } finally {
      this.busy.set(false);
    }
  }

  async save(): Promise<void> {
    this.busy.set(true);
    try {
      const canvas = await this.renderer.square(this.input());
      const ok = await this.sharer.save(canvas, `taaza-${todayKey()}.png`);
      this.flash(ok ? this.i.t('common.done') : '!');
    } finally {
      this.busy.set(false);
    }
  }

  answer(posted: boolean): void {
    const id = this.asking();
    this.asking.set(null);
    if (posted && id) {
      this.store.confirmPost(id);
      void this.router.navigateByUrl('/home');
    }
  }

  private flash(text: string): void {
    this.toast.set(text);
    setTimeout(() => this.toast.set(''), 2200);
  }
}
