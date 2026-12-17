export type Lang = 'en' | 'ur';

/** Bump when the stored shape changes; add a migration in StoreService.migrate(). */
export const SCHEMA_VERSION = 1;

export type Unit = 'piece' | 'kg' | 'pao' | 'dozen' | 'litre' | 'plate' | 'pack';
export const UNITS: Unit[] = ['piece', 'kg', 'pao', 'dozen', 'litre', 'plate', 'pack'];

export interface Shop {
  name: string;
  businessType: string;
  area: string;
  phone: string;
  /** Display text built from openHour and closeHour, kept for cards and the server. */
  hours: string;
  /** Opening and closing hour, 0 to 23, or null when not set. */
  openHour: number | null;
  closeHour: number | null;
  channelLink: string;
}

export interface Item {
  id: string;
  /** Name exactly as the owner typed it, or the seed name in the language chosen at onboarding. */
  name: string;
  /** Optional names per language; seed items carry both. */
  names?: Partial<Record<Lang, string>>;
  /** Saved photo reference (file URI on device, data URL in the browser). */
  photo?: string;
  /** Price in rupees for one `unit`; empty means no price is shown for this item. */
  price?: number | null;
  unit?: Unit;
  timesPosted: number;
}

export interface PhotoOverride {
  photo: string;
  /** Local date (YYYY-MM-DD) the override is valid for. */
  date: string;
}

export interface Post {
  id: string;
  date: string;
  itemIds: string[];
  sharedAt: string;
  confirmed: boolean;
}

export interface AppEvent {
  type: string;
  at: string;
  detail?: string;
}

export interface AppState {
  schemaVersion: number;
  onboarded: boolean;
  appLang: Lang;
  cardLang: Lang;
  captionLang: Lang;
  /** What a post contains: the image card, the caption text, or both. At least one is always on. */
  postCard: boolean;
  postCaption: boolean;
  shop: Shop;
  items: Item[];
  cardColor: string;
  /** Whether cards and captions show each item's price. Asked during onboarding. */
  showPrices: boolean;
  /** Whether items have photos: a thumbnail grid on the home screen and a photo card, or plain lists. */
  showPhotos: boolean;
  selectedToday: string[];
  selectedDate: string;
  overrides: Record<string, PhotoOverride>;
  posts: Post[];
  reminder: { enabled: boolean; time: string };
  /** Usage events waiting to be sent to the server (not wired yet). */
  events: AppEvent[];
}

export const CARD_COLORS = ['#B8400A', '#0F7A43', '#1D4ED8', '#7C2D92', '#B91C1C', '#1F1A17'];

export function emptyState(): AppState {
  return {
    schemaVersion: SCHEMA_VERSION,
    onboarded: false,
    appLang: 'en',
    cardLang: 'en',
    captionLang: 'en',
    postCard: true,
    postCaption: true,
    shop: { name: '', businessType: '', area: '', phone: '+92 ', hours: '', openHour: null, closeHour: null, channelLink: '' },
    items: [],
    cardColor: CARD_COLORS[0],
    showPrices: false,
    showPhotos: true,
    selectedToday: [],
    selectedDate: '',
    overrides: {},
    posts: [],
    reminder: { enabled: false, time: '09:30' },
    events: [],
  };
}

/** "Today" is the device's local date; photos-for-today, streaks and counts all use it. */
export function todayKey(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
