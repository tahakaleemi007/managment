import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.barcodestudio.inventory',
  appName: 'Barcode Studio',
  webDir: 'dist',
  server: {
    // Serve wrapped assets over https://localhost so getUserMedia camera scanning runs in a secure context.
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
