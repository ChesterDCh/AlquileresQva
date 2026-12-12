import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Compilación estática para GitHub Pages: rutas relativas y sin servidor. */
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'GitHub',
    emptyOutDir: true,
    assetsDir: 'assets',
  },
});
