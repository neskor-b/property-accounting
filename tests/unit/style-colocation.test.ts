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

function cssFilesMatching(pattern: RegExp): string[] {
  const sourceRoot = path.resolve('src');

  return cssFiles(sourceRoot)
    .filter((filePath) => pattern.test(readFileSync(filePath, 'utf8')))
    .map((filePath) => path.relative(sourceRoot, filePath));
}

function cssFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return cssFiles(entryPath);
    }

    return entry.name.endsWith('.css') ? [entryPath] : [];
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

  it('never selects Ant Design internal classes', () => {
    expect(cssFilesMatching(/\.ant-[a-z]/)).toEqual([]);
  });

  it('keeps colours in the theme', () => {
    expect(cssFilesMatching(/#[0-9a-fA-F]{3,8}\b/)).toEqual([]);
  });
});
