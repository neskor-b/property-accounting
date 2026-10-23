import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDMG } from '@electron-forge/maker-dmg';
import { AutoUnpackNativesPlugin } from '@electron-forge/plugin-auto-unpack-natives';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';
import { createRequire } from 'node:module';

const { generateNotices } = createRequire(import.meta.url)(
  './tools/generate-third-party-notices.cjs',
);

const runtimeDependencyPaths = ['/node_modules/better-sqlite3', '/node_modules/node-addon-api'];

const config: ForgeConfig = {
  hooks: {
    prePackage: async () => {
      generateNotices(process.cwd());
    },
  },
  packagerConfig: {
    asar: true,
    extraResource: [
      'assets/third-party-notices.txt',
      'node_modules/electron/dist/LICENSE',
      'node_modules/electron/dist/LICENSES.chromium.html',
    ],
    icon: 'assets/app-icon',
    ignore: (file) => {
      if (!file) {
        return false;
      }

      const shouldInclude =
        file === '/.vite' ||
        file.startsWith('/.vite/') ||
        file === '/node_modules' ||
        runtimeDependencyPaths.some(
          (runtimeDependencyPath) =>
            file === runtimeDependencyPath || file.startsWith(`${runtimeDependencyPath}/`),
        );

      return !shouldInclude;
    },
  },
  rebuildConfig: {},
  makers: [
    new MakerSquirrel({ setupIcon: 'assets/app-icon.ico' }, ['win32']),
    new MakerZIP({}, ['darwin', 'win32']),
    new MakerDMG({}, ['darwin']),
  ],
  plugins: [
    new AutoUnpackNativesPlugin({}),
    new VitePlugin({
      // `build` can specify multiple entry builds, which can be Main process, Preload scripts, Worker process, etc.
      // If you are familiar with Vite configuration, it will look really familiar.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: 'src/main/index.ts',
          config: 'vite.main.config.ts',
          target: 'main',
        },
        {
          entry: 'src/preload/index.ts',
          config: 'vite.preload.config.ts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.ts',
        },
      ],
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;
