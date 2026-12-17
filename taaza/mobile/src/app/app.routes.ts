import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { Activation } from './core/activation';
import { Store } from './core/store';
import { ActivateScreen } from './screens/activate';
import { BusinessTypeScreen, GuideScreen, ItemsScreen, ShopScreen, WelcomeScreen } from './screens/onboarding';
import { HomeScreen } from './screens/home';
import { CardScreen } from './screens/card';
import { ReminderScreen, SetupScreen } from './screens/setup';
import { SettingsScreen } from './screens/settings';

const onboarded: CanActivateFn = () => inject(Store).state().onboarded || inject(Router).parseUrl('/welcome');
/** Nothing opens until this install has been activated with a one-time code. */
const activated: CanActivateFn = () => inject(Activation).active() || inject(Router).parseUrl('/activate');
const notActivated: CanActivateFn = () => !inject(Activation).active() || inject(Router).parseUrl('/');
const start: CanActivateFn = () => inject(Router).parseUrl(inject(Store).state().onboarded ? '/home' : '/welcome');

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [activated, start], children: [] },
  { path: 'activate', component: ActivateScreen, canActivate: [notActivated] },
  { path: 'welcome', component: WelcomeScreen, canActivate: [activated] },
  { path: 'type', component: BusinessTypeScreen, canActivate: [activated] },
  { path: 'shop', component: ShopScreen, canActivate: [activated] },
  { path: 'items', component: ItemsScreen, canActivate: [activated] },
  { path: 'guide', component: GuideScreen, canActivate: [activated] },
  { path: 'home', component: HomeScreen, canActivate: [activated, onboarded] },
  { path: 'card', component: CardScreen, canActivate: [activated, onboarded] },
  { path: 'setup', component: SetupScreen, canActivate: [activated, onboarded] },
  { path: 'reminder', component: ReminderScreen, canActivate: [activated, onboarded] },
  { path: 'settings', component: SettingsScreen, canActivate: [activated, onboarded] },
  { path: '**', redirectTo: '' },
];
