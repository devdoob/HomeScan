import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { Store } from './core/store';
import { BusinessTypeScreen, GuideScreen, ItemsScreen, ShopScreen, WelcomeScreen } from './screens/onboarding';
import { HomeScreen } from './screens/home';
import { CardScreen } from './screens/card';
import { ReminderScreen, SetupScreen } from './screens/setup';
import { SettingsScreen } from './screens/settings';

const onboarded: CanActivateFn = () => inject(Store).state().onboarded || inject(Router).parseUrl('/welcome');
const start: CanActivateFn = () => inject(Router).parseUrl(inject(Store).state().onboarded ? '/home' : '/welcome');

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [start], children: [] },
  { path: 'welcome', component: WelcomeScreen },
  { path: 'type', component: BusinessTypeScreen },
  { path: 'shop', component: ShopScreen },
  { path: 'items', component: ItemsScreen },
  { path: 'guide', component: GuideScreen },
  { path: 'home', component: HomeScreen, canActivate: [onboarded] },
  { path: 'card', component: CardScreen, canActivate: [onboarded] },
  { path: 'setup', component: SetupScreen, canActivate: [onboarded] },
  { path: 'reminder', component: ReminderScreen, canActivate: [onboarded] },
  { path: 'settings', component: SettingsScreen, canActivate: [onboarded] },
  { path: '**', redirectTo: '' },
];
