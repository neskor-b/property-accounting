import { defineConfig } from 'vite';
import { version } from './package.json';

// https://vitejs.dev/config
export default defineConfig({
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(version) },
  // Linked dependencies in a worktree must use the renderer's React instance.
  resolve: { dedupe: ['react', 'react-dom'] },
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE') return;
        warn(warning);
      },
    },
  },
});
