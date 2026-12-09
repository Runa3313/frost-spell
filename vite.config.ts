import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `host: true` lets you open the dev server from a phone on the same network.
// Note: camera & microphone only work on https:// or http://localhost.
export default defineConfig({
  // Relative asset paths so the build works from any sub-path / static host.
  base: './',
  plugins: [react()],
  // strictPort: if an old dev server is still running, fail loudly instead of
  // silently moving to 5174 (which leaves the OLD version open on 5173).
  server: { host: true, port: 5173, strictPort: true },
  preview: { port: 4173 },
  optimizeDeps: { exclude: ['@mediapipe/tasks-vision'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
