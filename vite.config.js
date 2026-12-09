import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// In dev, /nas goes straight to controlSite and /api to a locally running newtab-server
// (for /api/gold). In production the Go server does both, so the page only ever talks to its own origin.
export default defineConfig({
  plugins: [preact()],
  server: {
    proxy: {
      '/nas': { target: 'http://192.168.1.2:8080', rewrite: (p) => p.replace(/^\/nas/, '') },
      '/api': 'http://127.0.0.1:5000',
    },
  },
});
