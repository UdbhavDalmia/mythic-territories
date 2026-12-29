import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@sounds': path.resolve(__dirname, './src/sounds'),
      '@services': path.resolve(__dirname, './src/services'),
      '@shared': path.resolve(__dirname, '../shared'),
      '@frostLord': path.resolve(__dirname, '../shared/units/frostLord'),
      '@ashTyrant': path.resolve(__dirname, '../shared/units/ashTyrant'),
      '@glacialMage': path.resolve(__dirname, '../shared/units/glacialMage'),
      '@soulLinker': path.resolve(__dirname, '../shared/units/soulLinker'),
      '@magmaShaper': path.resolve(__dirname, '../shared/units/magmaShaper'),
      '@iceWeaver': path.resolve(__dirname, '../shared/units/iceWeaver'),
      '@ashReaper': path.resolve(__dirname, '../shared/units/ashReaper'),
      '@iceWisp': path.resolve(__dirname, '../shared/units/iceWisp'),
      '@yeti': path.resolve(__dirname, '../shared/units/yeti'),
      '@glacialBrute': path.resolve(__dirname, '../shared/units/glacialBrute'),
      '@frostArcher': path.resolve(__dirname, '../shared/units/frostArcher'),
      '@icebladeDuelist': path.resolve(__dirname, '../shared/units/icebladeDuelist'),
      '@permafrostRavager': path.resolve(__dirname, '../shared/units/permafrostRavager'),
      '@glacierMonk': path.resolve(__dirname, '../shared/units/glacierMonk'),
      '@frostLordClient': path.resolve(__dirname, './src/units/frostLord'),
      '@ashTyrantClient': path.resolve(__dirname, './src/units/ashTyrant'),
      '@glacialMageClient': path.resolve(__dirname, './src/units/glacialMage'),
      '@soulLinkerClient': path.resolve(__dirname, './src/units/soulLinker'),
      '@magmaShaperClient': path.resolve(__dirname, './src/units/magmaShaper'),
      '@iceWeaverClient': path.resolve(__dirname, './src/units/iceWeaver'),
      '@ashReaperClient': path.resolve(__dirname, './src/units/ashReaper'),
      '@iceWispClient': path.resolve(__dirname, './src/units/iceWisp'),
      '@yetiClient': path.resolve(__dirname, './src/units/yeti'),
      '@glacialBruteClient': path.resolve(__dirname, './src/units/glacialBrute'),
      '@frostArcherClient': path.resolve(__dirname, './src/units/frostArcher'),
      '@icebladeDuelistClient': path.resolve(__dirname, './src/units/icebladeDuelist'),
      '@permafrostRavagerClient': path.resolve(__dirname, './src/units/permafrostRavager'),
      '@glacierMonkClient': path.resolve(__dirname, './src/units/glacierMonk'),
      'lucide-react/dist/esm/icons': path.resolve(__dirname, './node_modules/lucide-react/dist/esm/icons'),
    },
  },
  optimizeDeps: {
    include: ['lucide-react', 'gsap'],
  },
  build: {
    target: 'es2020',
    minify: 'esbuild',
    sourcemap: false,
    reportCompressedSize: false,
    chunkSizeWarningLimit: 600,
    modulePreload: {
      resolveDependencies(filename, deps, { hostId: _hostId, hostType: _hostType }) {
        // Only preload critical core runtime dependencies, deferring on-demand multiplayer chunks
        return deps.filter(dep => !dep.includes('multiplayer') && !dep.includes('firebase'));
      }
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalizedId = id.replace(/\\/g, '/');
          if (normalizedId.includes('node_modules/react') || normalizedId.includes('node_modules/react-dom') || normalizedId.includes('node_modules/scheduler')) {
            return 'vendor-react';
          }
          if (normalizedId.includes('node_modules/gsap')) {
            return 'vendor-gsap';
          }
          if (normalizedId.includes('node_modules/@firebase/firestore') || normalizedId.includes('node_modules/firebase/firestore')) {
            return 'vendor-firebase-firestore';
          }
          if (normalizedId.includes('node_modules/@firebase/auth') || normalizedId.includes('node_modules/firebase/auth')) {
            return 'vendor-firebase-auth';
          }
          if (normalizedId.includes('node_modules/firebase') || normalizedId.includes('node_modules/@firebase')) {
            return 'vendor-firebase';
          }
          if (normalizedId.includes('src/services/multiplayer')) {
            return 'multiplayer';
          }
          if (normalizedId.includes('/shared/')) {
            return 'game-engine';
          }
        }
      }
    }
  },
  server: {
    port: 5173
  }
});
