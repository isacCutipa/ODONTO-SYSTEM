import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// /api se redirige al backend: así no hay problemas de CORS.
// Se usa 127.0.0.1 (no "localhost") para evitar la demora de resolver IPv6 en macOS.
const proxy = { '/api': 'http://127.0.0.1:3000' };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy }, // npm run preview: versión compilada, más rápida
});
