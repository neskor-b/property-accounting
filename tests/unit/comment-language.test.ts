import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const CYRILLIC = /[Ѐ-ӿ]/;
// Comments may quote interface text or error codes verbatim; quotes are exempt.
const QUOTED = /«[^»]*»|'[^']*'|"[^"]*"|`[^`]*`/g;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return sourceFiles(entryPath);
    }

    return /\.tsx?$/.test(entry.name) ? [entryPath] : [];
  });
}

function commentsOf(filePath: string): ts.CommentRange[] {
  const text = readFileSync(filePath, 'utf8');
  const sourceFile = ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const ranges = new Map<number, ts.CommentRange>();

  const collect = (node: ts.Node): void => {
    const found = [
      ...(ts.getLeadingCommentRanges(text, node.getFullStart()) ?? []),
      ...(ts.getTrailingCommentRanges(text, node.getEnd()) ?? []),
    ];

    for (const range of found) {
      ranges.set(range.pos, range);
    }

    node.getChildren(sourceFile).forEach(collect);
  };

  collect(sourceFile);

  return [...ranges.values()];
}

function nonEnglishComments(roots: string[]): string[] {
  return roots.flatMap((root) =>
    sourceFiles(path.resolve(root)).flatMap((filePath) => {
      const text = readFileSync(filePath, 'utf8');

      return commentsOf(filePath)
        .filter((range) => CYRILLIC.test(text.slice(range.pos, range.end).replace(QUOTED, '')))
        .map((range) => {
          const line = text.slice(0, range.pos).split('\n').length;

          return `${path.relative(process.cwd(), filePath)}:${line}`;
        });
    }),
  );
}

describe('comment language', () => {
  it('writes every code comment in English', () => {
    expect(nonEnglishComments(['src', 'tests'])).toEqual([]);
  });
});
