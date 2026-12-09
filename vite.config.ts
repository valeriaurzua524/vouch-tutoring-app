import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The UI calls the API at /api. In development Vite forwards those requests to
// the backend in server/ (npm run dev there, port 4000), so the browser sees one
// origin and no CORS setup is needed. Override the target with VOUCH_API.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: process.env.VOUCH_API ?? 'http://localhost:4000', changeOrigin: true },
    },
  },
});
