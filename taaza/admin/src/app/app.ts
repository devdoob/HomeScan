import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { CodesPage } from './codes';
import { Session } from './core/firebase';
import { STATUS_LABEL, ShopRow, ShopsSource, Status, daysSince, statusOf } from './core/shops';

type SortKey = 'idle' | 'name' | 'posts' | 'joined' | 'followers';

@Component({
  selector: 'app-root',
  imports: [DatePipe, CodesPage],
  template: `
    <header>
      <h1>Taaza admin</h1>
      @if (!session.configured) { <span class="sample">Sample data. Firebase is not connected yet.</span> }
      @if (session.email(); as email) {
        <span class="who">{{ email }}</span>
        <button class="plain small" (click)="session.signOut()">Sign out</button>
      }
    </header>

    @if (session.configured && !session.ready()) {
      <p class="gate">Loading...</p>
    } @else if (session.configured && !session.email()) {
      <div class="gate">
        <p>Sign in with the admin Google account to see shops and manage activation codes.</p>
        <button class="plain" (click)="session.signIn()">Sign in with Google</button>
        @if (session.error()) { <p class="bad" role="alert">{{ session.error() }}</p> }
      </div>
    } @else if (session.configured && !session.isAdmin()) {
      <p class="gate bad" role="alert">This Google account is not an admin of Taaza. Sign out and use the admin account.</p>
    } @else {
    <nav class="tabs" aria-label="Sections">
      <button [class.on]="tab() === 'shops'" [attr.aria-current]="tab() === 'shops' ? 'page' : null" (click)="tab.set('shops')">Shops</button>
      <button [class.on]="tab() === 'codes'" [attr.aria-current]="tab() === 'codes' ? 'page' : null" (click)="tab.set('codes')">Activation codes</button>
    </nav>

    @if (tab() === 'codes') {
      <app-codes />
    } @else {
    @if (source.error()) { <p class="bad" role="alert">{{ source.error() }}</p> }
    <section class="tiles" aria-label="Shops by status">
      <button class="tile" [class.on]="filter() === 'all'" (click)="filter.set('all')"><b>{{ rows().length }}</b><span>All shops</span></button>
      @for (s of statuses; track s) {
        <button class="tile" [class.on]="filter() === s" (click)="filter.set(s)"><b>{{ counts()[s] }}</b><span>{{ label[s] }}</span></button>
      }
    </section>

    <section class="bar">
      <label>Search <input type="search" [value]="query()" (input)="query.set($any($event.target).value)" placeholder="Shop, owner or city" /></label>
      <label>Sort
        <select [value]="sort()" (change)="sort.set($any($event.target).value)">
          <option value="idle">Longest since last post</option>
          <option value="name">Shop name</option>
          <option value="posts">Most posts</option>
          <option value="followers">Most followers</option>
          <option value="joined">Newest</option>
        </select>
      </label>
      <button class="plain" (click)="exportCsv()">Export CSV</button>
    </section>

    <div class="scroll">
      <table>
        <thead>
          <tr><th>Shop</th><th>Type</th><th>City</th><th>Joined</th><th class="n">Items</th><th class="n">Photos</th><th class="n">Posts</th><th class="n">Shares</th><th>Last post</th><th class="n">Streak</th><th class="n">Followers</th><th>Status</th><th></th></tr>
        </thead>
        <tbody>
          @for (r of visible(); track r.id) {
            <tr>
              <td>
                @if (r.channelLink) { <a [href]="r.channelLink" target="_blank" rel="noopener"><b>{{ r.name }}</b></a> } @else { <b>{{ r.name }}</b> }
                <div class="sub">{{ r.owner }}</div>
              </td>
              <td>{{ r.businessType }}</td>
              <td>{{ r.city }}</td>
              <td>{{ r.createdAt | date: 'd MMM' }}</td>
              <td class="n">{{ r.itemCount }}</td>
              <td class="n">{{ r.photoCount }}</td>
              <td class="n">{{ r.postCount }}</td>
              <td class="n">{{ r.sharesOpened }}</td>
              <td>{{ lastPost(r) }}</td>
              <td class="n">{{ r.currentStreak }}</td>
              <td class="n">{{ r.channelFollowers ?? '' }}</td>
              <td><span class="status" [attr.data-s]="status(r)">{{ label[status(r)] }}</span></td>
              <td><a class="wa" [href]="'https://wa.me/' + r.whatsappNumber.replace('+', '')" target="_blank" rel="noopener">WhatsApp</a></td>
            </tr>
          } @empty {
            <tr><td colspan="13" class="empty">No shops match.</td></tr>
          }
        </tbody>
      </table>
    </div>
    }
    }
  `,
  styles: `
    :host { display: block; max-width: 1280px; margin: 0 auto; padding: 20px 16px 40px; }
    header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 12px; margin-bottom: 16px; }
    h1 { margin: 0; font-size: 24px; }
    .sample { font-size: 13px; background: #fdebdd; color: #3b2a1e; padding: 4px 10px; border-radius: 8px; }
    .who { margin-inline-start: auto; font-size: 13px; color: #5f5650; }
    .small { height: 36px; }
    .gate { padding: 28px; border: 1.5px solid #d9d4ce; border-radius: 12px; background: #fff; }
    .bad { color: #8f1d1d; font-weight: 600; }
    .tabs { display: flex; gap: 6px; margin-bottom: 16px; border-bottom: 1.5px solid #d9d4ce; }
    .tabs button { border: 0; background: none; font: inherit; font-weight: 600; color: #5f5650; padding: 10px 14px; min-height: 44px; cursor: pointer; border-bottom: 3px solid transparent; margin-bottom: -1.5px; }
    .tabs button.on { color: #1f1a17; border-bottom-color: #b8400a; }
    .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; margin-bottom: 16px; }
    .tile { text-align: start; padding: 12px 14px; border-radius: 12px; border: 1.5px solid #d9d4ce; background: #fff; display: flex; flex-direction: column; gap: 2px; cursor: pointer; font: inherit; color: inherit; min-height: 44px; }
    .tile.on { border: 2px solid #b8400a; background: #fdebdd; }
    .tile b { font-size: 26px; line-height: 1.1; }
    .tile span { font-size: 13px; color: #5f5650; }
    .bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; margin-bottom: 12px; }
    .bar label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; font-weight: 600; color: #5f5650; }
    .bar input, .bar select, .plain { height: 44px; padding: 0 12px; border-radius: 10px; border: 1.5px solid #8f867e; background: #fff; font: inherit; color: #1f1a17; }
    .plain { cursor: pointer; font-weight: 600; }
    .scroll { overflow-x: auto; border: 1.5px solid #d9d4ce; border-radius: 12px; background: #fff; }
    table { border-collapse: collapse; width: 100%; min-width: 980px; font-size: 14px; }
    th, td { padding: 10px 12px; text-align: start; border-bottom: 1px solid #ede8e2; white-space: nowrap; }
    th { font-size: 12px; color: #5f5650; font-weight: 600; background: #faf9f6; }
    tr:last-child td { border-bottom: 0; }
    .n { text-align: end; font-variant-numeric: tabular-nums; }
    .sub { font-size: 12px; color: #5f5650; }
    .empty { text-align: center; color: #5f5650; padding: 28px; }
    a { color: #8f3207; }
    .wa { font-weight: 600; color: #0b5d33; }
    .status { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; border: 1.5px solid currentColor; }
    .status[data-s='active'] { color: #0b5d33; background: #e3f4e9; }
    .status[data-s='slipping'] { color: #7a4a00; background: #fff3d6; }
    .status[data-s='inactive'] { color: #8f1d1d; background: #fde8e8; }
    .status[data-s='never'] { color: #4a413a; background: #f1eeea; }
    .status[data-s='onboarding'] { color: #1e3a8a; background: #e6edff; }
  `,
})
export class App {
  readonly source = inject(ShopsSource);
  readonly session = inject(Session);
  readonly tab = signal<'shops' | 'codes'>('shops');
  readonly rows = this.source.rows;
  readonly statuses: Status[] = ['active', 'slipping', 'inactive', 'never', 'onboarding'];
  readonly label = STATUS_LABEL;

  readonly filter = signal<Status | 'all'>('all');
  readonly query = signal('');
  readonly sort = signal<SortKey>('idle');

  readonly counts = computed(() => {
    const c: Record<Status, number> = { active: 0, slipping: 0, inactive: 0, never: 0, onboarding: 0 };
    for (const r of this.rows()) c[statusOf(r)]++;
    return c;
  });

  readonly visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    const f = this.filter();
    const list = this.rows().filter(
      (r) => (f === 'all' || statusOf(r) === f) && (!q || `${r.name} ${r.owner} ${r.city}`.toLowerCase().includes(q)),
    );
    const idle = (r: ShopRow) => daysSince(r.lastPostAt ?? r.lastShareAt) ?? 9999;
    const by: Record<SortKey, (a: ShopRow, b: ShopRow) => number> = {
      idle: (a, b) => idle(b) - idle(a),
      name: (a, b) => a.name.localeCompare(b.name),
      posts: (a, b) => b.postCount - a.postCount,
      followers: (a, b) => (b.channelFollowers ?? -1) - (a.channelFollowers ?? -1),
      joined: (a, b) => b.createdAt.localeCompare(a.createdAt),
    };
    return [...list].sort(by[this.sort()]);
  });

  status(r: ShopRow): Status {
    return statusOf(r);
  }

  lastPost(r: ShopRow): string {
    const d = daysSince(r.lastPostAt);
    if (d === null) return r.lastShareAt ? 'Share opened, not confirmed' : 'Never';
    return d === 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`;
  }

  exportCsv(): void {
    const head = ['Shop', 'Owner', 'Type', 'City', 'WhatsApp', 'Channel', 'Followers', 'Joined', 'Items', 'Photos', 'Posts', 'Shares', 'Last post', 'Streak', 'Status'];
    const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = this.visible().map((r) =>
      [r.name, r.owner, r.businessType, r.city, r.whatsappNumber, r.channelLink, r.channelFollowers, r.createdAt, r.itemCount, r.photoCount, r.postCount, r.sharesOpened, r.lastPostAt, r.currentStreak, STATUS_LABEL[statusOf(r)]].map(cell).join(','),
    );
    const blob = new Blob([[head.map(cell).join(','), ...lines].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'taaza-shops.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
