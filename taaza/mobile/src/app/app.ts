import { Component, NgZone, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { App as CapApp } from '@capacitor/app';
import { Capacitor, PluginListenerHandle } from '@capacitor/core';
import { BackService, backAction } from './core/back';
import { I18n } from './core/i18n';
import { Store } from './core/store';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <router-outlet />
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
})
export class App implements OnInit, OnDestroy {
  readonly i = inject(I18n);
  private readonly router = inject(Router);
  private readonly store = inject(Store);
  private readonly back = inject(BackService);
  private readonly zone = inject(NgZone);
  readonly askExit = signal(false);
  private listener: PluginListenerHandle | null = null;

  async ngOnInit(): Promise<void> {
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
