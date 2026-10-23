/** Generates bundled notices from the installed, locked Ant Design Charts dependency tree. */
const { readFileSync, writeFileSync, readdirSync, existsSync, realpathSync } = require('node:fs');
const { resolve, dirname, join } = require('node:path');
const project = resolve(__dirname, '..');
const packages = new Map();
function locate(name, from) {
  let current = from;
  while (true) {
    const candidate = join(current, 'node_modules', name, 'package.json');
    if (existsSync(candidate)) return realpathSync(candidate);
    const parent = dirname(current);
    if (parent === current) throw new Error(`Missing installed chart dependency: ${name}`);
    current = parent;
  }
}
function visit(name, from) {
  const manifest = locate(name, from);
  if (packages.has(manifest)) return;
  const folder = dirname(manifest);
  const metadata = JSON.parse(readFileSync(manifest, 'utf8'));
  const notices = readdirSync(folder)
    .filter((file) => /^(licen[cs]e|copying|notice)(\.|$)/i.test(file))
    .map((file) => `${file}\n${readFileSync(join(folder, file), 'utf8')}`);
  packages.set(manifest, {
    name: metadata.name,
    version: metadata.version,
    text: notices.join('\n\n'),
    license: metadata.license,
  });
  for (const dependency of Object.keys(metadata.dependencies ?? {})) visit(dependency, folder);
}
visit('@ant-design/plots', project);
const output = [...packages.values()].sort(
  (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
);
writeFileSync(
  join(project, 'assets', 'chart-third-party-notices.txt'),
  'Ant Design Charts: bundled dependency copyright and licence notices\nGenerated from the installed dependency tree.\n\n' +
    output
      .map(
        (entry) =>
          `===== ${entry.name}@${entry.version} (${entry.license ?? 'see LICENSE'}) =====\n${entry.text || 'Declared licence: ' + entry.license}\n`,
      )
      .join('\n'),
);
process.stdout.write(`Wrote chart notices for ${output.length} dependency packages.\n`);
