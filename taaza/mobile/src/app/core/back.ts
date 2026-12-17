import { Injectable } from '@angular/core';

/** What the Android back button should do on a given screen. */
export type BackAction = { kind: 'go'; url: string } | { kind: 'askExit' };

const ONBOARDING_ORDER = ['/welcome', '/type', '/shop', '/items', '/guide'];

/**
 * Back never closes the app silently.
 * - During first-time setup it steps back one onboarding screen.
 * - On every other screen it returns to the home screen.
 * - On the home screen (or the first setup screen) it asks before closing.
 */
export function backAction(url: string, onboarded: boolean): BackAction {
  const path = '/' + (url.split('?')[0].replace(/^\/?#?\/?/, '').split('/')[0] || '');
  if (path === '/activate') return { kind: 'askExit' };
  if (!onboarded) {
    const i = ONBOARDING_ORDER.indexOf(path);
    return i > 0 ? { kind: 'go', url: ONBOARDING_ORDER[i - 1] } : { kind: 'askExit' };
  }
  return path === '/home' ? { kind: 'askExit' } : { kind: 'go', url: '/home' };
}

/**
 * Screens with an open sheet register a closer here, so back closes the sheet first.
 * The closer returns true when it closed something.
 */
@Injectable({ providedIn: 'root' })
export class BackService {
  private closer: (() => boolean) | null = null;

  setOverlayCloser(fn: (() => boolean) | null): void {
    this.closer = fn;
  }

  closeOverlay(): boolean {
    return this.closer ? this.closer() : false;
  }
}
