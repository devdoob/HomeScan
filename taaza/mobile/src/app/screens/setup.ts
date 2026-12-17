import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import QRCode from 'qrcode';
import { I18n } from '../core/i18n';
import { Store } from '../core/store';
import { Sharer } from '../core/share';
import { CardRenderer } from '../core/card';

const CHANNEL_RE = /^https:\/\/(www\.)?whatsapp\.com\/channel\/[A-Za-z0-9_-]{8,}/;

@Component({
  selector: 'app-setup',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="screen">
      <div class="row">
        <a class="icon-btn" routerLink="/home" [attr.aria-label]="i.t('common.back')">
          <svg class="flip" aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4l-6 6 6 6" /></svg>
        </a>
        <h1 style="font-size: 22px">{{ i.t('setup.title') }}</h1>
      </div>

      <div class="panel row" style="align-items: flex-start">
        <span class="num">1</span>
        <span class="stack" style="gap: 2px"><b>{{ i.t('setup.s1t') }}</b><span class="muted">{{ i.t('setup.s1b') }}</span></span>
      </div>

      <div class="panel stack">
        <div class="row" style="align-items: flex-start">
          <span class="num" [class.ok]="saved()">2</span>
          <span class="stack" style="gap: 2px"><b>{{ i.t('setup.s2t') }}</b><span class="muted">{{ i.t('setup.s2b') }}</span></span>
        </div>
        <div class="field">
          <div class="row" style="gap: 8px">
            <input type="url" dir="ltr" inputmode="url" [(ngModel)]="link" placeholder="https://whatsapp.com/channel/…" [attr.aria-label]="i.t('setup.s2t')" />
            <button class="btn outline" style="width: auto" (click)="paste()">{{ i.t('setup.paste') }}</button>
          </div>
        </div>
        @if (link().trim() && !valid()) { <div class="muted" style="color: #b91c1c">{{ i.t('setup.linkBad') }}</div> }
        @if (saved()) { <div class="muted" style="color: var(--green-ink); font-weight: 600">{{ i.t('setup.linkOk') }}</div> }
        <button class="btn" [disabled]="!valid() || saved()" (click)="saveLink()">{{ i.t('common.save') }}</button>
      </div>

      <div class="panel stack" [class.dim]="!saved()">
        <div class="row" style="align-items: flex-start">
          <span class="num">3</span>
          <span class="stack" style="gap: 2px"><b>{{ i.t('setup.s3t') }}</b><span class="muted">{{ i.t('setup.s3b') }}</span></span>
        </div>
        @if (poster(); as src) {
          <img class="poster" [src]="src" alt="" />
          <button class="btn" (click)="sharePoster()">{{ i.t('setup.download') }}</button>
        }
      </div>
    </div>
  `,
  styles: `
    .num.ok { background: var(--green); color: #fff; }
    .dim { opacity: 0.55; }
    .poster { width: 100%; border: 1.5px solid var(--line); border-radius: 12px; }
  `,
})
export class SetupScreen {
  readonly i = inject(I18n);
  readonly store = inject(Store);
  private readonly sharer = inject(Sharer);
  private readonly renderer = inject(CardRenderer);

  readonly link = signal(this.store.state().shop.channelLink);
  readonly valid = computed(() => CHANNEL_RE.test(this.link().trim()));
  readonly saved = computed(() => !!this.store.state().shop.channelLink && this.store.state().shop.channelLink === this.link().trim());
  readonly poster = signal<string | null>(null);
  private posterCanvas: HTMLCanvasElement | null = null;

  constructor() {
    effect(() => {
      const s = this.store.state();
      this.i.lang();
      if (s.shop.channelLink) void this.drawPoster(s.shop.channelLink, s.shop.name, s.cardColor);
      else this.poster.set(null);
    });
  }

  async paste(): Promise<void> {
    try {
      const text = await navigator.clipboard.readText();
      if (text) this.link.set(text.trim());
    } catch {
      /* clipboard permission refused: the owner can long-press and paste */
    }
  }

  saveLink(): void {
    this.store.update((s) => (s.shop.channelLink = this.link().trim()));
    this.store.log('channel_link_saved');
  }

  /** A5 portrait poster at 150 dpi: shop name, QR to the channel, one line of instruction. */
  private async drawPoster(url: string, shopName: string, color: string): Promise<void> {
    const lang = this.i.lang();
    const fam = lang === 'ur' ? 'Inter, "Noto Nastaliq Urdu", serif' : 'Inter, sans-serif';
    const scan = this.i.t('setup.scan');
    try {
      await Promise.all([document.fonts.load(`700 60px ${fam}`, shopName + scan), document.fonts.load('700 40px Inter', 'aaza'), document.fonts.load('500 40px Inter', 'Made with')]);
    } catch {
      /* fallback font */
    }
    const W = 874, H = 1240;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, W, 250);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = lang === 'ur' ? 'rtl' : 'ltr';
    ctx.fillStyle = '#FFFFFF';
    let size = 76;
    do {
      ctx.font = `700 ${size}px ${fam}`;
      size -= 4;
    } while (ctx.measureText(shopName).width > W - 100 && size > 36);
    ctx.fillText(shopName, W / 2, 125);
    const qr = document.createElement('canvas');
    await QRCode.toCanvas(qr, url, { width: 600, margin: 1, errorCorrectionLevel: 'M' });
    ctx.drawImage(qr, (W - 600) / 2, 310);
    ctx.fillStyle = '#1F1A17';
    size = 50;
    do {
      ctx.font = `700 ${size}px ${fam}`;
      size -= 2;
    } while (ctx.measureText(scan).width > W - 100 && size > 26);
    ctx.fillText(scan, W / 2, 1010);
    this.renderer.madeWith(ctx, 'center', W / 2, 1150, 36);
    this.posterCanvas = c;
    this.poster.set(c.toDataURL('image/png'));
  }

  async sharePoster(): Promise<void> {
    if (!this.posterCanvas) return;
    await this.sharer.image(this.posterCanvas, this.store.state().shop.name, 'taaza-qr-poster.png');
    this.store.log('poster_shared');
  }
}

@Component({
  selector: 'app-reminder',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="screen">
      <div class="row">
        <a class="icon-btn" routerLink="/home" [attr.aria-label]="i.t('common.back')">
          <svg class="flip" aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4l-6 6 6 6" /></svg>
        </a>
        <h1 style="font-size: 22px">{{ i.t('reminder.title') }}</h1>
      </div>
      <label class="panel row between">
        <span class="stack" style="gap: 2px"><b>{{ i.t('reminder.on') }}</b><span class="muted">{{ i.t('reminder.lead') }}</span></span>
        <input type="checkbox" class="switch" [(ngModel)]="enabled" />
      </label>
      <div class="field">
        <label class="label" for="rtime">{{ i.t('reminder.time') }}</label>
        <input id="rtime" type="time" dir="ltr" [(ngModel)]="time" [disabled]="!enabled()" />
      </div>
      @if (message()) { <div class="note"><b>{{ message() }}</b></div> }
      <div class="spacer"></div>
      <button class="btn" (click)="save()">{{ i.t('common.save') }}</button>
    </div>
  `,
  styles: `
    .switch { appearance: none; width: 56px; height: 32px; flex: none; border-radius: 16px; background: #cfc9c2; position: relative; transition: background 0.15s; }
    .switch::after { content: ''; position: absolute; top: 3px; inset-inline-start: 3px; width: 26px; height: 26px; border-radius: 13px; background: #fff; transition: inset-inline-start 0.15s; }
    .switch:checked { background: var(--green); }
    .switch:checked::after { inset-inline-start: 27px; }
    @media (prefers-reduced-motion: reduce) { .switch, .switch::after { transition: none; } }
  `,
})
export class ReminderScreen {
  readonly i = inject(I18n);
  private readonly store = inject(Store);
  readonly enabled = signal(this.store.state().reminder.enabled);
  readonly time = signal(this.store.state().reminder.time);
  readonly message = signal('');

  async save(): Promise<void> {
    let ok = true;
    if (Capacitor.isNativePlatform()) {
      await LocalNotifications.cancel({ notifications: [{ id: 1 }] });
      if (this.enabled()) {
        const perm = await LocalNotifications.requestPermissions();
        ok = perm.display === 'granted';
        if (ok) {
          const [hour, minute] = this.time().split(':').map(Number);
          await LocalNotifications.schedule({
            notifications: [{
              id: 1,
              title: this.i.t('reminder.notifTitle'),
              body: this.i.t('reminder.notifBody'),
              schedule: { on: { hour, minute }, allowWhileIdle: true },
            }],
          });
        }
      }
    }
    this.store.update((s) => (s.reminder = { enabled: this.enabled() && ok, time: this.time() }));
    this.store.log('reminder_set', this.enabled() && ok ? this.time() : 'off');
    this.message.set(ok ? this.i.t('reminder.saved') : this.i.t('reminder.denied'));
  }
}
