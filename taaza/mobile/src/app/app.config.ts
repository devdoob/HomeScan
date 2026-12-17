import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';
import { routes } from './app.routes';
import { Activation } from './core/activation';
import { Store } from './core/store';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Hash URLs work from the app's local files without any server rewrite rules.
    provideRouter(routes, withHashLocation()),
    // Stored data is loaded before the first screen so routing knows whether onboarding is done.
    provideAppInitializer(() => {
      const store = inject(Store);
      const activation = inject(Activation);
      return Promise.all([store.load(), activation.load()]).then(() => undefined);
    }),
  ],
};
