import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { CODE_STATUS_LABEL, CODE_VALID_DAYS, CodeRow, CodeStatus, Codes, formatCode } from './core/codes';

@Component({
  selector: 'app-codes',
  imports: [DatePipe],
  template: `
    <section class="tiles" aria-label="Codes by status">
      @for (s of statuses; track s) {
        <div class="tile"><b>{{ counts()[s] }}</b><span>{{ label[s] }}</span></div>
      }
    </section>

    <form class="bar" (submit)="$event.preventDefault(); create()">
      <label>Shop or person <input #shop type="text" [value]="shopName()" (input)="shopName.set(shop.value)" placeholder="Who is this code for?" /></label>
      <label>WhatsApp number (optional) <input #ph type="tel" [value]="phone()" (input)="phone.set(ph.value)" placeholder="03xx xxxxxxx" /></label>
      <button class="primary" type="submit" [disabled]="busy() || !shopName().trim()">Create code</button>
    </form>
    <p class="hint">A code works on one phone, once. Unused codes stop working after {{ validDays }} days.</p>
    @if (codes.error() || error()) { <p class="err" role="alert">{{ codes.error() || error() }}</p> }

    @if (fresh(); as f) {
      <div class="fresh">
        <div><span>New code for {{ f.shopName }}</span><b>{{ fmt(f.code) }}</b></div>
        <button class="plain" (click)="copy(f.code)">{{ copied() === f.code ? 'Copied' : 'Copy' }}</button>
        <a class="plain wa" [href]="waLink(f)" target="_blank" rel="noopener">Send on WhatsApp</a>
      </div>
    }

    <div class="scroll">
      <table>
        <thead><tr><th>Code</th><th>For</th><th>Status</th><th>Created</th><th>Used on</th><th>Phone that used it</th><th></th></tr></thead>
        <tbody>
          @for (r of codes.rows(); track r.code) {
            <tr>
              <td><b class="mono">{{ fmt(r.code) }}</b></td>
              <td>{{ r.shopName }}<div class="sub">{{ r.phone }}</div></td>
              <td><span class="status" [attr.data-s]="r.status">{{ label[r.status] }}</span></td>
              <td>{{ r.createdAt | date: 'd MMM, h:mm a' }}</td>
              <td>{{ r.usedAt | date: 'd MMM, h:mm a' }}</td>
              <td class="dev">{{ r.device }}</td>
              <td class="acts">
                @if (r.status === 'new') {
                  <button class="link" (click)="copy(r.code)">{{ copied() === r.code ? 'Copied' : 'Copy' }}</button>
                  <a class="link wa" [href]="waLink(r)" target="_blank" rel="noopener">WhatsApp</a>
                }
                @if (r.status === 'new' || r.status === 'used') {
                  <button class="link danger" (click)="revoke(r)">Revoke</button>
                }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="empty">No codes yet.</td></tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin-bottom: 16px; }
    .tile { padding: 12px 14px; border-radius: 12px; border: 1.5px solid #d9d4ce; background: #fff; display: flex; flex-direction: column; gap: 2px; }
    .tile b { font-size: 26px; line-height: 1.1; }
    .tile span { font-size: 13px; color: #5f5650; }
    .bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; }
    .bar label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; font-weight: 600; color: #5f5650; flex: 1 1 200px; }
    .bar input, .plain, .primary { height: 44px; padding: 0 14px; border-radius: 10px; border: 1.5px solid #8f867e; background: #fff; font: inherit; color: #1f1a17; }
    .plain, .primary { cursor: pointer; font-weight: 600; display: inline-flex; align-items: center; text-decoration: none; }
    .primary { background: #b8400a; border-color: #b8400a; color: #fff; }
    .primary:disabled { background: #d9d4ce; border-color: #d9d4ce; color: #5f5650; cursor: default; }
    .hint { font-size: 13px; color: #5f5650; margin: 8px 0 14px; }
    .err { color: #8f1d1d; font-weight: 600; font-size: 14px; }
    .fresh { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 14px 16px; margin-bottom: 14px; border-radius: 12px; background: #e3f4e9; border: 1.5px solid #0b5d33; }
    .fresh div { display: flex; flex-direction: column; margin-inline-end: auto; }
    .fresh span { font-size: 13px; color: #0b5d33; }
    .fresh b { font-size: 28px; letter-spacing: 0.08em; font-variant-numeric: tabular-nums; }
    .scroll { overflow-x: auto; border: 1.5px solid #d9d4ce; border-radius: 12px; background: #fff; }
    table { border-collapse: collapse; width: 100%; min-width: 820px; font-size: 14px; }
    th, td { padding: 10px 12px; text-align: start; border-bottom: 1px solid #ede8e2; white-space: nowrap; }
    th { font-size: 12px; color: #5f5650; font-weight: 600; background: #faf9f6; }
    tr:last-child td { border-bottom: 0; }
    .mono { letter-spacing: 0.06em; }
    .sub, .dev { font-size: 12px; color: #5f5650; }
    .dev { max-width: 240px; overflow: hidden; text-overflow: ellipsis; }
    .empty { text-align: center; color: #5f5650; padding: 28px; }
    .acts .link { margin-inline-end: 14px; }
    .link { border: 0; background: none; padding: 0; font: inherit; font-weight: 600; color: #8f3207; cursor: pointer; text-decoration: underline; min-height: 24px; }
    .wa { color: #0b5d33; }
    .danger { color: #8f1d1d; }
    .status { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; border: 1.5px solid currentColor; }
    .status[data-s='new'] { color: #1e3a8a; background: #e6edff; }
    .status[data-s='used'] { color: #0b5d33; background: #e3f4e9; }
    .status[data-s='revoked'] { color: #8f1d1d; background: #fde8e8; }
    .status[data-s='expired'] { color: #4a413a; background: #f1eeea; }
  `,
})
export class CodesPage {
  readonly codes = inject(Codes);
  readonly statuses: CodeStatus[] = ['new', 'used', 'revoked', 'expired'];
  readonly label = CODE_STATUS_LABEL;
  readonly validDays = CODE_VALID_DAYS;
  readonly fmt = formatCode;

  readonly shopName = signal('');
  readonly phone = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly copied = signal('');
  readonly freshCode = signal('');
  readonly fresh = computed(() => this.codes.rows().find((r) => r.code === this.freshCode() && r.status === 'new') ?? null);

  readonly counts = computed(() => {
    const c: Record<CodeStatus, number> = { new: 0, used: 0, revoked: 0, expired: 0 };
    for (const r of this.codes.rows()) c[r.status]++;
    return c;
  });

  async create(): Promise<void> {
    if (this.busy() || !this.shopName().trim()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      this.freshCode.set(await this.codes.create(this.shopName().trim(), this.phone().trim()));
      this.shopName.set('');
      this.phone.set('');
    } catch (e) {
      this.error.set('The code was not created: ' + ((e as { code?: string; message?: string }).code ?? (e as Error).message));
    }
    this.busy.set(false);
  }

  async revoke(r: CodeRow): Promise<void> {
    const note = r.status === 'used' ? ' The phone using it will be locked the next time it is online.' : '';
    if (!confirm(`Revoke ${formatCode(r.code)} for ${r.shopName}?${note}`)) return;
    try {
      await this.codes.revoke(r.code);
    } catch (e) {
      this.error.set('The code was not revoked: ' + ((e as { code?: string }).code ?? 'unknown error'));
    }
  }

  async copy(code: string): Promise<void> {
    await navigator.clipboard.writeText(formatCode(code));
    this.copied.set(code);
    setTimeout(() => this.copied.set(''), 1500);
  }

  /** Opens WhatsApp with the code typed out; to the shop's number when one was given. */
  waLink(r: CodeRow): string {
    const text = `Taaza activation code: ${formatCode(r.code)}\nیہ کوڈ صرف ایک فون پر، ایک بار چلے گا۔ ایپ کھول کر یہ کوڈ لکھیں۔`;
    let n = r.phone.replace(/\D/g, '');
    if (n.startsWith('0')) n = '92' + n.slice(1);
    return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
  }
}
