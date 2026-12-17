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

      <div class="frame">
        @if (preview(); as src) { <img [src]="src" alt="" /> }
      </div>

      <div class="row" style="gap: 8px">
        <span class="label side">{{ i.t('card.colour') }}</span>
        @for (c of colors; track c) {
          <button class="swatch" [class.on]="store.state().cardColor === c" [attr.aria-label]="c" [attr.aria-pressed]="store.state().cardColor === c" (click)="setColor(c)"><i [style.background]="c"></i></button>
        }
      </div>
      <div class="row" style="gap: 8px">
        <span class="label side">{{ i.t('card.cardLang') }}</span>
        @for (l of langs; track l.id) {
          <button class="chip grow" [class.on]="store.state().cardLang === l.id" [attr.lang]="l.id" (click)="setCardLang(l.id)">{{ l.label }}</button>
        }
      </div>
      <div class="row" style="gap: 8px">
        <span class="label side">{{ i.t('card.captionLang') }}</span>
        @for (l of langs; track l.id) {
          <button class="chip grow" [class.on]="store.state().captionLang === l.id" [attr.lang]="l.id" (click)="setCaptionLang(l.id)">{{ l.label }}</button>
        }
      </div>

      <div class="field">
        <label class="label" for="cap">{{ i.t('card.caption') }}</label>
        <textarea id="cap" rows="7" [attr.dir]="store.state().captionLang === 'ur' ? 'rtl' : 'ltr'" [attr.lang]="store.state().captionLang" [(ngModel)]="caption"></textarea>
      </div>

      <div class="spacer"></div>
      <button class="btn green" [disabled]="busy()" (click)="post('square')">{{ i.t('card.post') }}</button>
      <div class="grid2">
        <button class="btn ghost" [disabled]="busy()" (click)="post('status')">{{ i.t('card.status') }}</button>
        <button class="btn ghost" [disabled]="busy()" (click)="save()">{{ i.t('card.save') }}</button>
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
    .side { width: 62px; flex: none; }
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
      const canvas = kind === 'square' ? await this.renderer.square(this.input()) : await this.renderer.status(this.input());
      await this.sharer.copy(this.caption());
      const postId = this.store.recordShare();
      const opened = await this.sharer.image(canvas, this.caption(), `taaza-${todayKey()}-${kind}.png`);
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
