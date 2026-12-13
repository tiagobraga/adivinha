import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "br.ia.curio.adivinha",
  appName: "Adivinha?",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
  android: {
    adjustMarginsForEdgeToEdge: "auto",
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: "#F6F2E9",
      showSpinner: false,
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#F6F2E9",
    },
  },
};

export default config;
