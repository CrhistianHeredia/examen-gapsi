// Configuración leída de las variables VITE_* del entorno
const env = import.meta.env

if (!env.VITE_API_URL) {
  throw new Error('Falta VITE_API_URL en la configuración')
}

export const config = {
  apiUrl: env.VITE_API_URL,
  firebase: {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  },
  authEmulatorHost: env.VITE_AUTH_EMULATOR_HOST,
}
