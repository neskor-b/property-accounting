/** Writes the installed runtime dependency closure's licence texts; refuses unapproved or missing licences. */
const { readFileSync, writeFileSync, readdirSync, existsSync, realpathSync } = require('node:fs');
const { resolve, dirname, join } = require('node:path');

const approvedLicences = new Set([
  'MIT',
  'Unlicense',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'Apache-2.0',
  'Apache-2.0 AND MIT',
  'MIT AND ISC',
  '(MIT AND Zlib)',
  '(MIT OR GPL-3.0)',
  'MIT or GPL-2.0',
  '(MIT OR CC0-1.0)',
]);

function locate(name, from) {
  let current = from;
  while (true) {
    const candidate = join(current, 'node_modules', name, 'package.json');
    if (existsSync(candidate)) return realpathSync(candidate);
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function licenceFiles(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^(licen[cs]e|copying|notice)([._-]|$)/i.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((entry) => `${entry.name}\n${readFileSync(join(folder, entry.name), 'utf8')}`);
}

function generateNotices(project) {
  const packages = new Map();
  const licenceFolder = join(project, 'assets', 'dependency-licenses');
  const sourcesFile = join(licenceFolder, 'sources.json');
  const sources = existsSync(sourcesFile) ? JSON.parse(readFileSync(sourcesFile, 'utf8')) : {};
  function visit(name, from, optional = false) {
    const manifest = locate(name, from);
    if (!manifest) {
      if (optional) return;
      throw new Error(`Missing installed runtime dependency: ${name}`);
    }
    if (packages.has(manifest)) return;
    const folder = dirname(manifest);
    const metadata = JSON.parse(readFileSync(manifest, 'utf8'));
    const notices = licenceFiles(folder);
    if (notices.length === 0) {
      for (const entry of readdirSync(folder)) {
        if (!/^readme(\.|$)/i.test(entry)) continue;
        const readme = readFileSync(join(folder, entry), 'utf8');
        if (/Permission is hereby granted, free of charge/.test(readme))
          notices.push(`${entry}\n${readme}`);
      }
    }
    const supplement = sources[`${name}@${metadata.version}`];
    if (supplement) {
      notices.push(
        `Upstream licence sources: ${supplement.sources.join(', ')}\n${readFileSync(join(licenceFolder, supplement.file), 'utf8')}`,
      );
    }
    const text = notices.join('\n\n');
    const licence =
      metadata.license ??
      (/Permission is hereby granted, free of charge/.test(text) ? 'MIT' : null);
    if (!approvedLicences.has(licence))
      throw new Error(`Unapproved licence: ${name}@${metadata.version}: ${licence}`);
    if (!text) throw new Error(`Missing licence text: ${name}@${metadata.version}`);
    packages.set(manifest, { name: metadata.name, version: metadata.version, licence, text });
    for (const dependency of Object.keys(metadata.dependencies ?? {})) {
      visit(dependency, folder, dependency in (metadata.optionalDependencies ?? {}));
    }
    for (const dependency of Object.keys(metadata.optionalDependencies ?? {}))
      visit(dependency, folder, true);
    for (const dependency of Object.keys(metadata.peerDependencies ?? {}))
      visit(dependency, folder, true);
  }
  const root = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8'));
  for (const name of Object.keys(root.dependencies ?? {})) visit(name, project);
  const output = [...packages.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  );
  writeFileSync(
    join(project, 'assets', 'third-party-notices.txt'),
    'AssetLedger: runtime dependency copyright and licence notices\n' +
      'Dual licences containing OR are used under MIT. AND requirements are preserved.\n' +
      'Electron and Chromium notices are distributed separately alongside the Electron runtime.\n\n' +
      output
        .map(
          (entry) =>
            `===== ${entry.name}@${entry.version} (${entry.licence}) =====\n${entry.text}\n`,
        )
        .join('\n'),
  );
  return output.length;
}

module.exports = { generateNotices };
if (require.main === module) {
  process.stdout.write(
    `Wrote runtime notices for ${generateNotices(resolve(__dirname, '..'))} dependency packages.\n`,
  );
}
