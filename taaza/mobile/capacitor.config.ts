import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'pk.taaza.app',
  appName: 'Taaza',
  webDir: 'dist/mobile/browser',
  // Same colour as the launch window and the app, so nothing flashes white while the app loads.
  backgroundColor: '#FAFAF8',
};

export default config;
