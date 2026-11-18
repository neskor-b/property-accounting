import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { MakerWix } from '@electron-forge/maker-wix';
import { AutoUnpackNativesPlugin } from '@electron-forge/plugin-auto-unpack-natives';
import { describe, expect, it } from 'vitest';
import forgeConfig from '../../forge.config';

describe('desktop packaging icons', () => {
  it('configures the extensionless icon path used by both desktop platforms', () => {
    expect(forgeConfig.packagerConfig?.icon).toBe('assets/app-icon');
  });

  it.each(['icns', 'ico'])('ships the .%s icon required by the target platform', (extension) => {
    const iconPath = path.resolve(`assets/app-icon.${extension}`);

    expect(existsSync(iconPath), `${iconPath} is missing`).toBe(true);
  });

  it('provides multiple Windows icon resolutions for shell views', () => {
    const windowsIcon = readFileSync(path.resolve('assets/app-icon.ico'));

    expect(windowsIcon.readUInt16LE(4)).toBeGreaterThanOrEqual(7);
  });

  it('configures the Windows MSI as a wizard with a directory choice and the setup icon', async () => {
    const wixMaker = forgeConfig.makers?.find(
      (maker): maker is MakerWix => maker instanceof MakerWix,
    );

    expect(wixMaker).toBeDefined();
    await wixMaker?.prepareConfig('x64');
    expect(wixMaker?.config).toMatchObject({
      icon: path.resolve('assets/app-icon.ico'),
      language: 1058,
      defaultInstallMode: 'perUser',
      ui: { chooseDirectory: true },
    });
    expect(wixMaker?.config.upgradeCode).toMatch(/^[0-9A-F-]{36}$/);
  });
});

describe('native dependency packaging', () => {
  it('copies the Vite output and native runtime dependencies into the application', () => {
    const ignore = forgeConfig.packagerConfig?.ignore;

    expect(typeof ignore).toBe('function');
    if (typeof ignore !== 'function') {
      throw new Error('Expected packagerConfig.ignore to be a function');
    }

    expect(ignore('')).toBe(false);
    expect(ignore('/.vite/build/main.js')).toBe(false);
    expect(ignore('/node_modules')).toBe(false);
    expect(ignore('/node_modules/better-sqlite3/lib/index.js')).toBe(false);
    expect(ignore('/node_modules/node-addon-api/index.js')).toBe(false);
    expect(ignore('/src/main/index.ts')).toBe(true);
    expect(ignore('/node_modules/react/index.js')).toBe(true);
  });

  it('configures native Node binaries to be unpacked from the ASAR archive', () => {
    expect(forgeConfig.plugins?.some((plugin) => plugin instanceof AutoUnpackNativesPlugin)).toBe(
      true,
    );
  });
});
