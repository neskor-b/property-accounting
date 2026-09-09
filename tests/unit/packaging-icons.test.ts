import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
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

  it('uses the Windows icon for the Squirrel setup executable', async () => {
    const squirrelMaker = forgeConfig.makers?.find(
      (maker): maker is MakerSquirrel => maker instanceof MakerSquirrel,
    );

    expect(squirrelMaker).toBeDefined();
    await squirrelMaker?.prepareConfig('x64');
    expect(squirrelMaker?.config).toMatchObject({ setupIcon: 'assets/app-icon.ico' });
  });
});
