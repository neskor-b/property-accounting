import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return sourceFiles(entryPath);
    }

    return /\.[jt]sx?$/.test(entry.name) ? [entryPath] : [];
  });
}

describe('component style organization', () => {
  it('keeps every imported CSS module beside the component that imports it', () => {
    const sourceRoot = path.resolve('src');
    const misplacedImports = sourceFiles(sourceRoot).flatMap((filePath) => {
      const source = readFileSync(filePath, 'utf8');
      const imports = source.matchAll(/from\s+['"]([^'"]+\.module\.css)['"]/g);

      return [...imports]
        .filter(([, importPath]) => path.dirname(importPath) !== '.')
        .map(([, importPath]) => `${path.relative(sourceRoot, filePath)} -> ${importPath}`);
    });

    expect(misplacedImports).toEqual([]);
  });
});
