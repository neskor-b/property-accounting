const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { generateNotices } = require('./generate-third-party-notices.cjs');

test('collects transitive copyright notices and infers MIT from licence text', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'assetledger-notices-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { parent: '1' } }));
  for (const [name, dependencies] of [
    ['parent', { child: '1' }],
    ['child', { parent: '1' }],
  ]) {
    const dir = join(root, 'node_modules', name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ name, version: '1.0.0', dependencies }),
    );
    writeFileSync(
      join(dir, 'LICENSE'),
      `MIT License\nCopyright ${name}\nPermission is hereby granted, free of charge\n`,
    );
  }
  generateNotices(root);
  const output = readFileSync(join(root, 'assets/third-party-notices.txt'), 'utf8');
  assert.match(output, /child@1.0.0/);
  assert.match(output, /Copyright child/);
  assert.match(output, /Copyright parent/);
  assert.ok(output.indexOf('child@') < output.indexOf('parent@'));
  generateNotices(root);
  assert.equal(readFileSync(join(root, 'assets/third-party-notices.txt'), 'utf8'), output);
});

test('refuses a declared MIT dependency when no licence notice or reviewed supplement exists', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'assetledger-notices-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'node_modules', 'incomplete'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { incomplete: '1' } }));
  writeFileSync(
    join(root, 'node_modules/incomplete/package.json'),
    JSON.stringify({ name: 'incomplete', version: '1', license: 'MIT' }),
  );
  assert.throws(() => generateNotices(root), /Missing licence text/);
});

test('refuses an unapproved licence instead of silently shipping it', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'assetledger-notices-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'node_modules', 'restricted'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { restricted: '1' } }));
  writeFileSync(
    join(root, 'node_modules/restricted/package.json'),
    JSON.stringify({ name: 'restricted', version: '1', license: 'GPL-3.0-only' }),
  );
  writeFileSync(join(root, 'node_modules/restricted/LICENSE'), 'GPL-3.0-only');
  assert.throws(() => generateNotices(root), /Unapproved licence/);
});
