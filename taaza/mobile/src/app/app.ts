import { Component, NgZone, OnDestroy, OnInit, effect, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { App as CapApp } from '@capacitor/app';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { Activation } from './core/activation';
import { BackService, backAction } from './core/back';
import { I18n } from './core/i18n';
import { Store } from './core/store';
import { Sync } from './core/sync';
import { APP_VERSION } from './core/about';
import { LOGO, LogoComponent } from './core/logo';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, LogoComponent],
  template: `
    <router-outlet />
    @if (splash()) {
      <div class="splash" [class.leaving]="leaving()" aria-hidden="true">
        <div class="mark">
          <svg width="62" height="62" viewBox="0 0 100 100">
            <path [attr.d]="logo.t" fill="#fff" />
            <path class="leaf" [attr.d]="logo.leaf" fill="#B7F0CF" />
          </svg>
        </div>
        <div class="word"><app-logo [height]="40" /></div>
        <div class="tag">{{ i.t('splash.tagline') }}</div>
        <div class="ver" dir="ltr" lang="en">Version {{ version }}</div>
      </div>
    }
    @if (askExit()) {
      <div class="sheet-backdrop" (click)="askExit.set(false)">
        <div class="sheet" role="alertdialog" [attr.aria-label]="i.t('exit.title')" (click)="$event.stopPropagation()">
          <h1>{{ i.t('exit.title') }}</h1>
          <button class="btn ghost" (click)="askExit.set(false)">{{ i.t('exit.no') }}</button>
          <button class="btn" (click)="exit()">{{ i.t('exit.yes') }}</button>
        </div>
      </div>
    }
  `,
  styles: `
    .splash { position: fixed; inset: 0; z-index: 100; background: var(--bg); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 24px; text-align: center; transition: opacity 0.35s ease; }
    .splash.leaving { opacity: 0; }
    /* The mark sits where the native splash image shows it, so the hand-over is not visible. */
    .mark { width: 100px; height: 100px; border-radius: 24px; background: var(--accent); display: flex; align-items: center; justify-content: center; animation: pop 0.6s cubic-bezier(0.2, 0.9, 0.3, 1.2) both; }
    .leaf { transform-origin: 58px 34px; animation: grow 0.7s 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.4) both; }
    .word { animation: rise 0.5s 0.55s ease-out both; }
    .tag { color: var(--ink-2); font-size: 15px; animation: rise 0.5s 0.75s ease-out both; }
    .ver { position: absolute; bottom: calc(28px + env(safe-area-inset-bottom)); inset-inline: 0; color: var(--muted); font-size: 13px; animation: rise 0.5s 0.9s ease-out both; }
    @keyframes pop { from { transform: scale(0.86); } to { transform: scale(1); } }
    @keyframes grow { from { transform: scale(0) rotate(-40deg); } to { transform: scale(1) rotate(0); } }
    @keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) {
      .mark, .leaf, .word, .tag, .ver { animation: none; }
      .splash { transition: none; }
    }
  `,
})
export class App implements OnInit, OnDestroy {
  readonly logo = LOGO;
  readonly version = APP_VERSION;
  /** In-app splash shown for a moment after Android's own static splash image. */
  readonly splash = signal(true);
  readonly leaving = signal(false);
  readonly i = inject(I18n);
  private readonly router = inject(Router);
  private readonly store = inject(Store);
  private readonly back = inject(BackService);
  private readonly zone = inject(NgZone);
  readonly askExit = signal(false);
  private listener: PluginListenerHandle | null = null;

  constructor() {
    // If the admin revokes this install while it is open, go back to the code screen.
    const activation = inject(Activation);
    inject(Sync);
    effect(() => {
      if (!activation.active()) void this.router.navigateByUrl('/activate');
    });
  }

  async ngOnInit(): Promise<void> {
    setTimeout(() => this.leaving.set(true), 1700);
    setTimeout(() => this.splash.set(false), 2050);
    if (!Capacitor.isNativePlatform()) return;
    // Registering this listener stops Android from closing the app on back by itself.
    this.listener = await CapApp.addListener('backButton', () => this.zone.run(() => this.onBack()));
  }

  ngOnDestroy(): void {
    void this.listener?.remove();
  }

  onBack(): void {
    if (this.askExit()) {
      this.askExit.set(false);
      return;
    }
    if (this.back.closeOverlay()) return;
    const action = backAction(this.router.url, this.store.state().onboarded);
    if (action.kind === 'go') void this.router.navigateByUrl(action.url);
    else this.askExit.set(true);
  }

  exit(): void {
    this.askExit.set(false);
    void CapApp.exitApp();
  }
}
