import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the React app runs on :5173 and the API on :4000.
// The proxy forwards /api and the Socket.IO connection, so the browser
// only ever talks to one origin.
// `vite build --mode pages` makes the GitHub Pages demo: served from
// /lagos-delivery-tracker/ with the in-browser backend (see .env.pages).
export default defineConfig(({ mode }) => ({
  base: mode === 'pages' ? '/lagos-delivery-tracker/' : '/',
  plugins: [react()],
  server: {
    port: 5173,
    fs: { allow: ['..'] }, // the demo imports the routing code from ../server/src
    proxy: {
      '/api': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
}));
