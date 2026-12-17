import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { I18n, LANGS } from '../core/i18n';
import { Store } from '../core/store';
import { BUSINESS_TYPES, businessType } from '../core/seed';
import { Lang } from '../core/models';
import { LOGO, LogoComponent } from '../core/logo';

@Component({
  selector: 'app-welcome',
  imports: [RouterLink, LogoComponent],
  template: `
    <div class="screen" style="padding-top: calc(40px + env(safe-area-inset-top)); gap: 24px">
      <div class="stack" style="gap: 14px">
        <div class="row" style="gap: 14px" dir="ltr">
          <div class="mark" aria-hidden="true">
            <svg width="40" height="40" viewBox="0 0 100 100"><path [attr.d]="logo.t" fill="#fff" /><path [attr.d]="logo.leaf" fill="#B7F0CF" /></svg>
          </div>
          <app-logo [height]="38" />
        </div>
        <h1 style="font-size: 28px">{{ i.t('welcome.title') }}</h1>
        <div style="color: var(--ink-2)">{{ i.t('welcome.lead') }}</div>
      </div>
      <div class="stack" style="gap: 12px">
        @for (k of ['welcome.s1', 'welcome.s2', 'welcome.s3']; track k; let n = $index) {
          <div class="row" style="align-items: flex-start">
            <span class="num soft">{{ n + 1 }}</span><span>{{ i.t(k) }}</span>
          </div>
        }
      </div>
      <div class="stack">
        <div class="label">{{ i.t('welcome.lang') }}</div>
        <div class="grid2">
          @for (l of langs; track l.id) {
            <button class="chip" [class.on]="i.lang() === l.id" [attr.aria-pressed]="i.lang() === l.id"
                    [attr.lang]="l.id" style="min-height: 52px; font-size: 17px" (click)="store.setAppLang(l.id)">{{ l.label }}</button>
          }
        </div>
      </div>
      <div class="spacer"></div>
      <a class="btn" routerLink="/type">{{ i.t('welcome.start') }}</a>
      <div class="muted center">{{ i.t('welcome.time') }}</div>
    </div>
  `,
  styles: `
    .mark { width: 64px; height: 64px; flex: none; border-radius: 18px; background: var(--accent); display: flex; align-items: center; justify-content: center; }
    .num.soft { background: var(--accent-tint); color: var(--accent-ink); }
  `,
})
export class WelcomeScreen {
  readonly i = inject(I18n);
  readonly store = inject(Store);
  readonly langs = LANGS;
  readonly logo = LOGO;
}

@Component({
  selector: 'app-business-type',
  imports: [RouterLink],
  template: `
    <div class="screen">
      <div class="row" style="justify-content: flex-end"><a class="back" routerLink="/welcome">{{ i.t('common.back') }}</a></div>
      <div class="stack" style="gap: 4px">
        <h1>{{ i.t('type.title') }}</h1>
        <div class="muted">{{ i.t('type.lead') }}</div>
      </div>
      <div class="grid2">
        @for (t of types; track t.id) {
          <button class="tile" [class.on]="store.state().shop.businessType === t.id" (click)="pick(t.id)">
            <span class="ico">
              <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path [attr.d]="t.icon" /></svg>
            </span>
            <span>{{ t.name[i.lang()] }}</span>
          </button>
        }
      </div>
    </div>
  `,
  styles: `
    .back { color: var(--accent); font-weight: 600; font-size: 14px; padding: 10px 0; }
    .tile { min-height: 84px; padding: 8px 12px; border-radius: 16px; border: 0; background: var(--surface); box-shadow: var(--shadow); outline: 2px solid transparent; outline-offset: -2px; display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 550; text-align: start; }
    .tile.on { outline-color: var(--accent); }
    .ico { width: 44px; height: 44px; flex: none; border-radius: 22px; background: var(--accent-tint); color: var(--accent-ink); display: flex; align-items: center; justify-content: center; }
  `,
})
export class BusinessTypeScreen {
  readonly i = inject(I18n);
  readonly store = inject(Store);
  private readonly router = inject(Router);
  readonly types = BUSINESS_TYPES;

  pick(id: string): void {
    this.store.setBusinessType(id);
    void this.router.navigateByUrl('/shop');
  }
}

@Component({
  selector: 'app-shop',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="screen">
      <div class="stack" style="gap: 10px">
        <div class="row between label"><span>{{ i.t('shop.step') }}</span><a class="back" routerLink="/type">{{ i.t('common.back') }}</a></div>
        <div class="steps"><i class="on"></i><i></i><i></i></div>
      </div>
      <div class="stack" style="gap: 4px">
        <h1>{{ i.t('shop.title') }}</h1>
        <div class="muted">{{ i.t('shop.lead') }}</div>
      </div>
      <div class="field"><label class="label" for="sname">{{ i.t('shop.name') }}</label>
        <input id="sname" type="text" [(ngModel)]="name" autocomplete="organization" /></div>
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
      <div class="spacer"></div>
      <button class="btn" [disabled]="!name().trim()" (click)="next()">{{ i.t('common.continue') }}</button>
    </div>
  `,
  styles: `.back { color: var(--accent); font-weight: 600; font-size: 14px; padding: 10px 0; }`,
})
export class ShopScreen {
  readonly i = inject(I18n);
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  readonly name = signal(this.store.state().shop.name);
  readonly area = signal(this.store.state().shop.area);
  readonly phone = signal(this.store.state().shop.phone);
  readonly openHour = signal<number | null>(this.store.state().shop.openHour);
  readonly closeHour = signal<number | null>(this.store.state().shop.closeHour);
  readonly hoursList = Array.from({ length: 24 }, (_, h) => h);

  next(): void {
    this.store.update((s) => {
      s.shop.name = this.name().trim();
      s.shop.area = this.area().trim();
      s.shop.phone = this.phone().trim();
      const open = this.openHour();
      const close = this.closeHour();
      s.shop.openHour = open;
      s.shop.closeHour = close;
      s.shop.hours = open !== null && close !== null ? `${this.i.hourLabel('en', open)} to ${this.i.hourLabel('en', close)}` : '';
    });
    this.store.log('onboarding_step', 'shop');
    void this.router.navigateByUrl(this.store.state().onboarded ? '/home' : '/items');
  }
}

interface Choice {
  key: string;
  name: string;
  names?: Partial<Record<Lang, string>>;
  on: boolean;
}

@Component({
  selector: 'app-items',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="screen">
      <div class="stack" style="gap: 10px">
        <div class="row between label"><span>{{ i.t('items.step') }}</span><a class="back" routerLink="/shop">{{ i.t('common.back') }}</a></div>
        <div class="steps"><i class="on"></i><i class="on"></i><i></i></div>
      </div>
      <div class="stack" style="gap: 4px">
        <h1>{{ i.t('items.title') }}</h1>
        <div class="muted">{{ i.t('items.lead') }}</div>
      </div>
      <div class="chips">
        @for (c of choices(); track c.key) {
          <button class="chip" [class.on]="c.on" [attr.aria-pressed]="c.on" (click)="toggle(c.key)">{{ c.name }}</button>
        }
      </div>
      <div class="field">
        <label class="label" for="own">{{ i.t('items.else') }}</label>
        <div class="row" style="gap: 8px">
          <input id="own" type="text" [(ngModel)]="custom" [placeholder]="i.t('items.placeholder')" (keyup.enter)="addCustom()" />
          <button class="btn outline" style="width: auto" (click)="addCustom()">{{ i.t('common.add') }}</button>
        </div>
      </div>
      <div class="panel stack">
        <b>{{ i.t('price.ask') }}</b>
        <span class="muted">{{ i.t('price.askHint') }}</span>
        <div class="grid2">
          <button class="chip" [class.on]="prices()" [attr.aria-pressed]="prices()" (click)="prices.set(true)">{{ i.t('common.yes') }}</button>
          <button class="chip" [class.on]="!prices()" [attr.aria-pressed]="!prices()" (click)="prices.set(false)">{{ i.t('common.no') }}</button>
        </div>
      </div>
      <div class="panel stack">
        <b>{{ i.t('photos.ask') }}</b>
        <span class="muted">{{ i.t('photos.askHint') }}</span>
        <div class="grid2">
          <button class="chip" [class.on]="photos()" [attr.aria-pressed]="photos()" (click)="photos.set(true)">{{ i.t('common.yes') }}</button>
          <button class="chip" [class.on]="!photos()" [attr.aria-pressed]="!photos()" (click)="photos.set(false)">{{ i.t('common.no') }}</button>
        </div>
      </div>
      @if (photos()) {
        <div class="note"><b>{{ i.t('items.photosTitle') }}</b><span>{{ i.t('items.photosBody') }}</span></div>
      }
      <div class="spacer"></div>
      <button class="btn" [disabled]="count() === 0" (click)="next()">{{ i.t('items.continue', { n: count() }) }}</button>
    </div>
  `,
  styles: `.back { color: var(--accent); font-weight: 600; font-size: 14px; padding: 10px 0; }`,
})
export class ItemsScreen {
  readonly i = inject(I18n);
  private readonly store = inject(Store);
  private readonly router = inject(Router);
  readonly custom = signal('');
  readonly prices = signal(this.store.state().showPrices);
  readonly photos = signal(this.store.state().showPhotos);
  readonly choices = signal<Choice[]>(
    businessType(this.store.state().shop.businessType).items.map((n, idx) => ({
      key: 'seed' + idx,
      name: n[this.i.lang()],
      names: n,
      on: false,
    })),
  );
  readonly count = computed(() => this.choices().filter((c) => c.on).length);

  toggle(key: string): void {
    this.choices.update((list) => list.map((c) => (c.key === key ? { ...c, on: !c.on } : c)));
  }

  addCustom(): void {
    const name = this.custom().trim();
    if (!name) return;
    this.choices.update((list) => [...list, { key: 'own' + list.length, name, on: true }]);
    this.custom.set('');
  }

  next(): void {
    this.store.setOnboardingItems(this.choices().filter((c) => c.on).map((c) => ({ name: c.name, names: c.names })));
    this.store.setShowPrices(this.prices());
    this.store.update((s) => (s.showPhotos = this.photos()));
    void this.router.navigateByUrl('/guide');
  }
}

@Component({
  selector: 'app-guide',
  imports: [RouterLink],
  template: `
    <div class="screen">
      <div class="stack" style="gap: 10px">
        <div class="row between label"><span>{{ i.t('guide.step') }}</span>
          @if (!store.state().onboarded) { <a class="back" routerLink="/items">{{ i.t('common.back') }}</a> }
        </div>
        <div class="steps"><i class="on"></i><i class="on"></i><i class="on"></i></div>
      </div>
      <div class="stack" style="gap: 4px">
        <h1>{{ i.t('guide.title') }}</h1>
        <div class="muted">{{ i.t('guide.lead') }}</div>
      </div>
      @for (n of [1, 2, 3]; track n) {
        <div class="panel row" style="align-items: flex-start">
          <span class="num">{{ n }}</span>
          <span class="stack" style="gap: 2px">
            <b>{{ i.t('guide.s' + n + 't') }}</b>
            <span class="muted" style="color: var(--ink-2)">{{ i.t('guide.s' + n + 'b') }}</span>
          </span>
        </div>
      }
      <div class="spacer"></div>
      <button class="btn" (click)="start()">{{ i.t('guide.start') }}</button>
    </div>
  `,
  styles: `.back { color: var(--accent); font-weight: 600; font-size: 14px; padding: 10px 0; }`,
})
export class GuideScreen {
  readonly i = inject(I18n);
  readonly store = inject(Store);
  private readonly router = inject(Router);

  start(): void {
    if (!this.store.state().onboarded) this.store.finishOnboarding();
    void this.router.navigateByUrl('/home');
  }
}
