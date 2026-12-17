import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { I18n, LANGS } from '../core/i18n';
import { Store } from '../core/store';
import { businessType } from '../core/seed';

/**
 * Everything the owner chose during setup, editable later in one place.
 * The shop type is shown but locked: suggested items and wording were built from it.
 */
@Component({
  selector: 'app-settings',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="screen">
      <div class="row">
        <a class="icon-btn" routerLink="/home" [attr.aria-label]="i.t('common.back')">
          <svg class="flip" aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4l-6 6 6 6" /></svg>
        </a>
        <h1 style="font-size: 22px">{{ i.t('settings.title') }}</h1>
      </div>

      <div class="panel stack" style="gap: 14px">
        <div class="field"><label class="label" for="sname">{{ i.t('shop.name') }}</label>
          <input id="sname" type="text" [(ngModel)]="name" /></div>
        <div class="field"><label class="label" for="sarea">{{ i.t('shop.area') }}</label>
          <input id="sarea" type="text" [(ngModel)]="area" /></div>
        <div class="field"><label class="label" for="sphone">{{ i.t('shop.phone') }}</label>
          <input id="sphone" type="tel" dir="ltr" [(ngModel)]="phone" /></div>
        <div class="stack">
          <div class="label">{{ i.t('shop.hours') }}</div>
          <div class="grid2">
            <div class="field"><label class="label" for="sopen">{{ i.t('shop.opens') }}</label>
              <select id="sopen" [(ngModel)]="openHour">
                <option [ngValue]="null">{{ i.t('shop.notset') }}</option>
                @for (h of hoursList; track h) { <option [ngValue]="h">{{ i.hourLabel(i.lang(), h) }}</option> }
              </select></div>
            <div class="field"><label class="label" for="sclose">{{ i.t('shop.closes') }}</label>
              <select id="sclose" [(ngModel)]="closeHour">
                <option [ngValue]="null">{{ i.t('shop.notset') }}</option>
                @for (h of hoursList; track h) { <option [ngValue]="h">{{ i.hourLabel(i.lang(), h) }}</option> }
              </select></div>
          </div>
        </div>
      </div>

      <div class="panel stack">
        <div class="label">{{ i.t('settings.type') }}</div>
        <div class="row between">
          <b>{{ typeName() }}</b>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="color: var(--muted)"><rect x="4" y="9" width="12" height="8" rx="2" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></svg>
        </div>
        <span class="muted">{{ i.t('settings.typeLocked') }}</span>
      </div>

      <div class="panel stack" style="gap: 14px">
        <div class="stack">
          <b>{{ i.t('photos.ask') }}</b>
          <span class="muted">{{ i.t('photos.askHint') }}</span>
          <div class="grid2">
            <button class="chip" [class.on]="photos()" [attr.aria-pressed]="photos()" (click)="photos.set(true)">{{ i.t('common.yes') }}</button>
            <button class="chip" [class.on]="!photos()" [attr.aria-pressed]="!photos()" (click)="photos.set(false)">{{ i.t('common.no') }}</button>
          </div>
        </div>
        <div class="stack">
          <b>{{ i.t('price.ask') }}</b>
          <span class="muted">{{ i.t('price.askHint') }}</span>
          <div class="grid2">
            <button class="chip" [class.on]="prices()" [attr.aria-pressed]="prices()" (click)="prices.set(true)">{{ i.t('common.yes') }}</button>
            <button class="chip" [class.on]="!prices()" [attr.aria-pressed]="!prices()" (click)="prices.set(false)">{{ i.t('common.no') }}</button>
          </div>
        </div>
        <div class="stack">
          <b>{{ i.t('menu.language') }}</b>
          <div class="grid2">
            @for (l of langs; track l.id) {
              <button class="chip" [class.on]="i.lang() === l.id" [attr.lang]="l.id" (click)="store.setAppLang(l.id)">{{ l.label }}</button>
            }
          </div>
        </div>
      </div>

      <div class="spacer"></div>
      <button class="btn" [disabled]="!name().trim()" (click)="save()">{{ i.t('common.save') }}</button>
    </div>
  `,
})
export class SettingsScreen {
  readonly i = inject(I18n);
  readonly store = inject(Store);
  private readonly router = inject(Router);
  readonly langs = LANGS;
  readonly hoursList = Array.from({ length: 24 }, (_, h) => h);

  private readonly s = this.store.state();
  readonly name = signal(this.s.shop.name);
  readonly area = signal(this.s.shop.area);
  readonly phone = signal(this.s.shop.phone);
  readonly openHour = signal<number | null>(this.s.shop.openHour);
  readonly closeHour = signal<number | null>(this.s.shop.closeHour);
  readonly photos = signal(this.s.showPhotos);
  readonly prices = signal(this.s.showPrices);

  typeName(): string {
    return businessType(this.store.state().shop.businessType).name[this.i.lang()];
  }

  save(): void {
    this.store.update((s) => {
      const open = this.openHour();
      const close = this.closeHour();
      s.shop.name = this.name().trim();
      s.shop.area = this.area().trim();
      s.shop.phone = this.phone().trim();
      s.shop.openHour = open;
      s.shop.closeHour = close;
      s.shop.hours = open !== null && close !== null ? `${this.i.hourLabel('en', open)} to ${this.i.hourLabel('en', close)}` : '';
      s.showPhotos = this.photos();
      s.showPrices = this.prices();
    });
    this.store.log('settings_saved');
    void this.router.navigateByUrl('/home');
  }
}
