import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Activation, ActivationResult, CODE_LENGTH, formatCode, normalizeCode } from '../core/activation';
import { I18n, LANGS } from '../core/i18n';
import { LogoComponent } from '../core/logo';
import { Store } from '../core/store';

/** First screen of a fresh install: nothing else opens until a one-time code is accepted. */
@Component({
  selector: 'app-activate',
  imports: [LogoComponent],
  template: `
    <div class="screen">
      <div class="top"><app-logo [height]="34" /></div>
      <h1>{{ i.t('act.title') }}</h1>
      <p class="muted">{{ i.t('act.lead') }}</p>

      <div class="field">
        <label class="label" for="acode">{{ i.t('act.label') }}</label>
        <input id="acode" class="code" type="text" dir="ltr" lang="en" inputmode="text" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false"
          placeholder="XXXX-XXXX" maxlength="9" [value]="shown()" (input)="onInput($event)" (keyup.enter)="submit()" [attr.aria-invalid]="!!error()" aria-describedby="aerr" />
      </div>
      <div id="aerr" class="err" role="alert">{{ error() ? i.t('act.err.' + error()) : '' }}</div>

      <button class="btn" [disabled]="busy() || code().length !== len" (click)="submit()">{{ busy() ? i.t('act.checking') : i.t('act.button') }}</button>
      <div class="muted center">{{ i.t('act.net') }}</div>

      <div class="spacer"></div>
      <div class="grid2">
        @for (l of langs; track l.id) {
          <button class="chip" [class.on]="i.lang() === l.id" [attr.lang]="l.id" (click)="store.setAppLang(l.id)">{{ l.label }}</button>
        }
      </div>
    </div>
  `,
  styles: `
    .top { display: flex; justify-content: center; padding: 28px 0 12px; }
    .code { text-align: center; font-size: 26px; font-weight: 650; letter-spacing: 0.12em; height: 64px; font-family: Inter, sans-serif; }
    .code::placeholder { color: var(--line-strong); font-weight: 500; }
    .err { min-height: 22px; color: #a11919; font-weight: 550; font-size: 14px; }
  `,
})
export class ActivateScreen {
  readonly i = inject(I18n);
  readonly store = inject(Store);
  private readonly act = inject(Activation);
  private readonly router = inject(Router);
  readonly langs = LANGS;
  readonly len = CODE_LENGTH;

  readonly code = signal('');
  readonly busy = signal(false);
  readonly error = signal<Exclude<ActivationResult, 'ok'> | ''>('');
  readonly shown = () => formatCode(this.code());

  onInput(e: Event): void {
    const el = e.target as HTMLInputElement;
    this.code.set(normalizeCode(el.value));
    el.value = this.shown();
    this.error.set('');
  }

  async submit(): Promise<void> {
    if (this.busy() || this.code().length !== this.len) return;
    this.busy.set(true);
    const r = await this.act.activate(this.code());
    this.busy.set(false);
    if (r === 'ok') void this.router.navigateByUrl('/');
    else this.error.set(r);
  }
}
