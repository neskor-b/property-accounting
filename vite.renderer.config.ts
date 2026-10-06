import { defineConfig } from 'vite';

// https://vitejs.dev/config
export default defineConfig({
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
