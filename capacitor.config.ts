import type { CapacitorConfig } from '@capacitor/cli';

// Wrapper nativo de o2Wave.
// Estrategia: la app carga el sitio en vivo (https://o2wave.app) dentro de un
// WebView nativo. o2Wave es Next.js servido en Render (dinámico, no exportable a
// estático), por eso se envuelve el sitio en producción en lugar de empaquetar
// un build estático. android-www/ solo es la pantalla de reserva offline.
const config: CapacitorConfig = {
  appId: 'app.o2wave',
  appName: 'o2Wave',
  webDir: 'android-www',
  server: {
    url: 'https://o2wave.app',
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#0b0b0c',
      showSpinner: false,
    },
  },
};

export default config;
