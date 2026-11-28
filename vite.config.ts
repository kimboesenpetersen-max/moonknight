import { defineConfig } from 'vite';

// Relative stier, så spillet virker både på GitHub Pages (/moonknight/) og lokalt.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
