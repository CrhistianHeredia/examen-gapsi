import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // COOP como en Firebase Hosting (firebase.json): deja que el popup de Google
  // Sign-In se comunique con la app sin abrirla a otros orígenes
  server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups' } },
  preview: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups' } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.js'],
    env: {
      TZ: 'UTC',
      VITE_API_URL: 'http://localhost:8080',
      VITE_FIREBASE_API_KEY: 'test-key',
      VITE_FIREBASE_PROJECT_ID: 'demo-task-manager',
    },
  },
})
